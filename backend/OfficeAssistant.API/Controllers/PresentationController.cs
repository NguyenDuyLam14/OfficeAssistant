using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using OfficeAssistant.API.Data;
using OfficeAssistant.API.Services.AI;
using OfficeAssistant.API.Services.Files;
using DocumentFormat.OpenXml.Packaging;

namespace OfficeAssistant.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public sealed class PresentationController : ControllerBase
{
    private const int MinChars = 50;
    private const int MaxChars = 12000;

    private readonly IAIService _ai;
    private readonly ApplicationDbContext _db;
    private readonly LocalFileSearchService _files;
    private readonly IWebHostEnvironment _env;
    private readonly ILogger<PresentationController> _logger;

    public PresentationController(
        IAIService ai, ApplicationDbContext db, LocalFileSearchService files,
        IWebHostEnvironment env, ILogger<PresentationController> logger)
    {
        _ai = ai; _db = db; _files = files; _env = env; _logger = logger;
    }

    // POST api/Presentation/outline
    // Nguồn: documentId (văn bản của chính user) HOẶC content (dữ liệu tự cung cấp).
    [HttpPost("outline")]
    public async Task<IActionResult> Outline(
        OutlineRequest request, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
            return Unauthorized();

        var slideCount = Math.Clamp(request.SlideCount, 3, 12);
        var title = request.Title?.Trim() ?? string.Empty;
        var content = request.Content?.Trim() ?? string.Empty;

        if (request.DocumentId.HasValue)
        {
            var doc = await _db.Documents.AsNoTracking()
                .Where(x => x.DocumentId == request.DocumentId && x.UserId == userId)
                .Select(x => new { x.Title, x.Content, x.FilePath })
                .FirstOrDefaultAsync(cancellationToken);

            if (doc == null)
                return NotFound(new { message = "Không tìm thấy văn bản." });

            title = doc.Title;
            content = doc.Content?.Trim() ?? string.Empty;

            // Văn bản xuất từ mẫu Word chưa có Content: đọc từ file .docx.
            if (content.Length == 0 && !string.IsNullOrWhiteSpace(doc.FilePath))
                content = ReadGeneratedDocx(doc.FilePath);
        }

        if (content.Length < MinChars)
            return BadRequest(new { message = "Nội dung quá ngắn để tạo bài thuyết trình." });

        if (content.Length > MaxChars) content = content[..MaxChars];

        try
        {
            var outline = await _ai.GenerateSlideOutlineAsync(
                title, content, slideCount, request.Audience, cancellationToken);

            return Ok(outline);
        }
        catch (GeminiQuotaException ex)
        {
            return StatusCode(429, new
            {
                message = "AI đang tạm hết lượt sử dụng. Vui lòng thử lại sau.",
                retryAfterUtc = ex.RetryAfterUtc
            });
        }
        catch (InvalidOperationException ex) when (ex.Message.Contains("không phản hồi"))
        {
            return StatusCode(504, new
            {
                message = "AI không phản hồi. Vui lòng kiểm tra mạng và thử lại."
            });
        }
        catch (Exception ex) when (
            !(ex is OperationCanceledException && cancellationToken.IsCancellationRequested))
        {
            _logger.LogError(ex, "Lỗi khi AI lập dàn ý slide.");
            return StatusCode(500, new { message = "Không thể tạo dàn ý bài thuyết trình." });
        }
    }

    // POST api/Presentation/extract-text  (form-data: file)
    // Chỉ đọc chữ từ file, KHÔNG gọi AI (không tốn quota).
    [HttpPost("extract-text")]
    [RequestSizeLimit(10 * 1024 * 1024)]
    public async Task<IActionResult> ExtractText(
        [FromForm] IFormFile file, CancellationToken cancellationToken)
    {
        if (file == null || file.Length == 0)
            return BadRequest(new { message = "Vui lòng chọn file." });

        if (file.Length > 10 * 1024 * 1024)
            return BadRequest(new { message = "File không được vượt quá 10 MB." });

        if (!LocalFileSearchService.IsSummarizable(file.FileName))
            return BadRequest(new
            {
                message = "Hiện chỉ hỗ trợ file .docx, .pdf, .txt, .md, .csv."
            });

        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        var temp = Path.Combine(Path.GetTempPath(), $"ppt_{Guid.NewGuid():N}{ext}");
        string text;

        try
        {
            await using (var fs = new FileStream(temp, FileMode.Create))
            {
                await file.CopyToAsync(fs, cancellationToken);
            }

            text = await Task.Run(() => _files.ExtractText(temp), cancellationToken);
        }
        catch (Exception ex) when (
            ex is IOException or InvalidDataException or OpenXmlPackageException)
        {
            _logger.LogWarning(ex, "Không đọc được file upload.");
            return BadRequest(new
            {
                message = "Không đọc được file. File có thể bị lỗi hoặc đặt mật khẩu."
            });
        }
        finally
        {
            try { System.IO.File.Delete(temp); } catch { }
        }

        text = text.Trim();

        if (text.Length < MinChars)
            return BadRequest(new
            {
                message = "Nội dung quá ngắn hoặc trống. PDF dạng ảnh scan thì chưa đọc được chữ."
            });

        return Ok(new
        {
            fileName = file.FileName,
            text = text.Length > MaxChars ? text[..MaxChars] : text
        });
    }

    // Chỉ đọc file nằm trong Storage/Generated (chống ../).
    private string ReadGeneratedDocx(string relativePath)
    {
        var baseDir = Path.GetFullPath(Path.Combine(
            _env.ContentRootPath, "Storage", "Generated")) + Path.DirectorySeparatorChar;

        var full = Path.GetFullPath(Path.Combine(
            _env.ContentRootPath, relativePath.Replace('/', Path.DirectorySeparatorChar)));

        if (!full.StartsWith(baseDir, StringComparison.OrdinalIgnoreCase) || !System.IO.File.Exists(full))
            return string.Empty;

        try { return _files.ExtractText(full); }
        catch { return string.Empty; }
    }
}

public sealed class OutlineRequest
{
    public int? DocumentId { get; set; }
    public string? Title { get; set; }
    public string? Content { get; set; }
    public int SlideCount { get; set; } = 6;
    public string? Audience { get; set; }
}