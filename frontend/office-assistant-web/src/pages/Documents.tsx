import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import {
  Check,
  ChevronDown,
  Copy,
  Download,
  FileText,
  FileType2,
  LoaderCircle,
  Pencil,
  Plus,
  Presentation,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

import SummaryModal from "../components/common/SummaryModal";

import {
  askDocument,
  askText,
  summarizeDocument,
  summarizeText,
} from "../services/fileService";

import type { AnswerResult, SummaryResult } from "../services/fileService";

import api from "../services/api";

import axios from "axios";

import { useNavigate } from "react-router-dom";

// =========================================================
// KIỂU DỮ LIỆU
// =========================================================

interface GenerateDocumentRequest {
  documentType: string;
  documentTemplateId: number;
  userPrompt: string;
}

interface GenerateDocumentResponse {
  message: string;
  content: string;
}

type DocumentTemplate = {
  documentTemplateId: number;
  templateName: string;
  documentType: string;
  filePath: string | null;
  description: string | null;
  isActive: boolean;
  createdAt: string;
};

type DocumentItem = {
  documentId: number;
  title: string;
  documentType: string;
  content: string | null;
  userId: number;
  documentTemplateId: number | null;
  createdAt: string;
  updatedAt: string | null;
  hasFile?: boolean;
};

type DocumentForm = {
  title: string;
  documentType: string;
  content: string;
};

type TemplateFieldInfo = {
  fieldId: string;
  originalText: string;
  context: string;
};

const documentTypes = [
  "Thông báo",
  "Công văn",
  "Báo cáo",
  "Biên bản",
  "Quyết định",
  "Khác",
];

// Mỗi loại văn bản một màu để nhìn là nhận ra ngay trong danh sách.
const TYPE_STYLES: Record<string, { badge: string; dot: string }> = {
  "Thông báo": { badge: "bg-amber-50 text-amber-700", dot: "bg-amber-500" },
  "Công văn": { badge: "bg-sky-50 text-sky-700", dot: "bg-sky-500" },
  "Báo cáo": { badge: "bg-emerald-50 text-emerald-700", dot: "bg-emerald-500" },
  "Biên bản": { badge: "bg-violet-50 text-violet-700", dot: "bg-violet-500" },
  "Quyết định": { badge: "bg-rose-50 text-rose-700", dot: "bg-rose-500" },
  Khác: { badge: "bg-slate-100 text-slate-600", dot: "bg-slate-400" },
};

const getTypeStyle = (type: string) => TYPE_STYLES[type] ?? TYPE_STYLES["Khác"];

// Gợi ý nội dung cần nêu và ví dụ mẫu cho từng loại văn bản.
const PROMPT_GUIDES: Record<string, { hints: string[]; example: string }> = {
  "Thông báo": {
    hints: [
      "Đơn vị ban hành",
      "Nội dung chính",
      "Thời gian",
      "Địa điểm",
      "Đối tượng áp dụng",
      "Yêu cầu / lưu ý",
      "Người ký",
    ],
    example:
      "Soạn thông báo nghỉ lễ Quốc khánh 02/9 cho toàn thể CBNV. " +
      "Nghỉ từ 30/8 đến hết 03/9, đi làm lại ngày 04/9. " +
      "Bộ phận trực: Bảo vệ, IT. Người ký: Giám đốc Nguyễn Văn A.",
  },
  "Công văn": {
    hints: [
      "Cơ quan nhận",
      "Trích yếu (V/v)",
      "Căn cứ / lý do",
      "Nội dung đề nghị",
      "Thời hạn phản hồi",
      "Người ký",
    ],
    example:
      "Soạn công văn gửi Sở Tài chính đề nghị gia hạn nộp báo cáo quý 3 " +
      "đến 20/10 vì lý do chuyển đổi phần mềm kế toán.",
  },
  "Báo cáo": {
    hints: [
      "Kỳ báo cáo",
      "Đơn vị báo cáo",
      "Kết quả đạt được",
      "Số liệu chính",
      "Tồn tại / khó khăn",
      "Kiến nghị",
    ],
    example:
      "Báo cáo kết quả hoạt động tháng 10 của phòng Hành chính: " +
      "xử lý 120 văn bản, tổ chức 3 cuộc họp, còn tồn 5 hồ sơ.",
  },
  "Biên bản": {
    hints: [
      "Thời gian",
      "Địa điểm",
      "Thành phần tham dự",
      "Nội dung thảo luận",
      "Kết luận / phân công",
      "Chủ trì & thư ký",
    ],
    example:
      "Biên bản họp giao ban sáng 05/11 tại phòng họp tầng 2, " +
      "chủ trì: Trưởng phòng; thư ký: Lê Thị B. " +
      "Kết luận: hoàn thành báo cáo tuần trước thứ Sáu.",
  },
  "Quyết định": {
    hints: [
      "Căn cứ pháp lý",
      "Nội dung quyết định",
      "Đối tượng",
      "Hiệu lực từ ngày",
      "Người ký",
    ],
    example:
      "Quyết định bổ nhiệm ông Trần Văn C làm Trưởng phòng Kinh doanh, " +
      "có hiệu lực từ 01/12/2026.",
  },
  Khác: {
    hints: [
      "Mục đích văn bản",
      "Người nhận",
      "Nội dung chính",
      "Thời gian",
      "Người ký",
    ],
    example:
      "Nêu ngắn gọn mục đích, người nhận, nội dung chính và người ký của văn bản.",
  },
};

const inputClass =
  "w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100";

// =========================================================
// COMPONENT PHỤ
// =========================================================

// Một bước trong quy trình soạn thảo: số bước + đường nối dọc.
// Đây là quy trình tuần tự thật nên đánh số là phù hợp.
function Step({
  n,
  title,
  hint,
  last = false,
  right,
  children,
}: {
  n: number;
  title: string;
  hint?: ReactNode;
  last?: boolean;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="relative flex gap-4">
      <div className="flex flex-col items-center">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">
          {n}
        </span>
        {!last && <span className="mt-1 w-px flex-1 bg-slate-200" />}
      </div>

      <div className={`min-w-0 flex-1 ${last ? "" : "pb-7"}`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
            {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
          </div>
          {right}
        </div>

        <div className="mt-3">{children}</div>
      </div>
    </div>
  );
}

// Thu gọn / mở rộng mượt, không cần biết trước chiều cao nội dung.
function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div
      className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${
        open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
      }`}
    >
      <div className="overflow-hidden" aria-hidden={!open} inert={!open}>
        {children}
      </div>
    </div>
  );
}

function TypeBadge({ type }: { type: string }) {
  const style = getTypeStyle(type);

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${style.badge}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {type}
    </span>
  );
}

function Documents() {
  // =========================================================
  // STATE
  // =========================================================

  const navigate = useNavigate();

  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [templates, setTemplates] = useState<DocumentTemplate[]>([]);
  const [templatesLoading, setTemplatesLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [searchText, setSearchText] = useState("");
  const [filterType, setFilterType] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState<DocumentForm>({
    title: "",
    documentType: "Thông báo",
    content: "",
  });

  const [summaryTarget, setSummaryTarget] = useState<{
    title: string;
    load: () => Promise<SummaryResult>;
    ask?: (question: string) => Promise<AnswerResult>;
  } | null>(null);

  // ---------- Soạn thảo bằng AI ----------

  const [aiDocumentType, setAiDocumentType] = useState("Thông báo");
  const [aiTemplateId, setAiTemplateId] = useState<number | null>(null);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiContent, setAiContent] = useState("");
  const [isGeneratingAI, setIsGeneratingAI] = useState(false);
  const [aiError, setAiError] = useState("");

  const [isGeneratingWord, setIsGeneratingWord] = useState(false);
  const [isFilling, setIsFilling] = useState(false);
  const [wordError, setWordError] = useState("");

  const [templateFields, setTemplateFields] = useState<TemplateFieldInfo[]>([]);
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [fieldsLoading, setFieldsLoading] = useState(false);

  // Bước 2 có thể thu gọn / mở rộng.
  const [fieldsOpen, setFieldsOpen] = useState(true);

  const filledFieldValues = Object.fromEntries(
    Object.entries(fieldValues).filter(([, value]) => value.trim()),
  );

  const filledCount = Object.keys(filledFieldValues).length;
  const hasFieldValues = filledCount > 0;

  const clearTemplateFields = () => {
    setTemplateFields([]);
    setFieldValues({});
  };

  const [copied, setCopied] = useState(false);

  const guide = PROMPT_GUIDES[aiDocumentType] ?? PROMPT_GUIDES["Khác"];

  const selectedTemplate = templates.find(
    (template) => template.documentTemplateId === aiTemplateId,
  );

  const hasPrompt = aiPrompt.trim().length > 0;
  const canGenerateText = aiTemplateId !== null && hasPrompt;
  const canExportWord = aiTemplateId !== null && (hasPrompt || hasFieldValues);

  const textHelp =
    aiTemplateId === null
      ? "Chọn mẫu văn bản ở bước 1 để tiếp tục."
      : !hasPrompt
        ? "Nhập yêu cầu ở bước 3 để tạo nội dung."
        : "";

  const wordHelp =
    aiTemplateId === null
      ? "Chọn mẫu văn bản ở bước 1 để xuất Word."
      : !hasPrompt && !hasFieldValues
        ? "Nhập yêu cầu (bước 3) hoặc điền ít nhất một trường (bước 2)."
        : "";

  const isBusy = isGeneratingAI || isGeneratingWord || isFilling;

  const appendHint = (hint: string) => {
    setAiPrompt((current) => {
      const prefix = current.trim() ? current.replace(/\s+$/, "") + "\n" : "";
      return `${prefix}${hint}: `;
    });

    setTimeout(() => {
      const element = document.getElementById(
        "ai-prompt",
      ) as HTMLTextAreaElement | null;

      if (element) {
        element.focus();
        element.setSelectionRange(element.value.length, element.value.length);
      }
    }, 0);
  };

  const handleResetAI = () => {
    setAiPrompt("");
    setAiContent("");
    setAiError("");
    setWordError("");
    setFieldValues({});
  };

  const handleCopyAI = async () => {
    try {
      await navigator.clipboard.writeText(aiContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setAiError("Không thể sao chép. Hãy chọn nội dung và nhấn Ctrl + C.");
    }
  };

  const handleSaveAiContent = () => {
    setEditingId(null);

    setForm({
      title: selectedTemplate?.templateName ?? "",
      documentType: aiDocumentType,
      content: aiContent,
    });

    setError("");
    setModalOpen(true);
  };

  // Chọn mẫu: lưu ID, tải các trường của mẫu và mở Bước 2.
  const handleSelectTemplate = async (value: string) => {
    const id = value ? Number(value) : null;

    setAiTemplateId(id);
    clearTemplateFields();

    if (id === null) return;

    setFieldsOpen(true);

    try {
      setFieldsLoading(true);

      const response = await api.get<TemplateFieldInfo[]>(
        `/Word/template-fields/${id}`,
      );

      setTemplateFields(response.data);
    } catch (error) {
      console.error("Không thể tải các trường của mẫu:", error);
    } finally {
      setFieldsLoading(false);
    }
  };

  // Tạo nội dung dạng văn bản để xem trước và chỉnh sửa.
  const handleGenerateAI = async () => {
    if (aiTemplateId === null) {
      setAiError("Vui lòng chọn mẫu văn bản.");
      return;
    }

    if (!aiPrompt.trim()) {
      setAiError("Vui lòng nhập yêu cầu soạn thảo.");
      return;
    }

    setAiError("");
    setWordError("");
    setIsGeneratingAI(true);

    try {
      const response = await api.post<GenerateDocumentResponse>(
        "/AI/generate-document",
        {
          documentType: aiDocumentType,
          documentTemplateId: aiTemplateId,
          userPrompt: aiPrompt.trim(),
        } satisfies GenerateDocumentRequest,
      );

      setAiContent(response.data.content);
    } catch (error) {
      console.error("Lỗi khi gọi API AI:", error);

      if (axios.isAxiosError(error)) {
        const message = error.response?.data?.message;
        setAiError(message ?? "Không thể kết nối tới dịch vụ AI.");
      } else if (error instanceof Error) {
        setAiError(error.message);
      } else {
        setAiError("Đã xảy ra lỗi khi gọi AI.");
      }
    } finally {
      setIsGeneratingAI(false);
    }
  };

  // AI điền các trường còn trống, giữ nguyên phần người dùng đã nhập.
  const handleFillFields = async () => {
    if (aiTemplateId === null) {
      setWordError("Vui lòng chọn mẫu văn bản.");
      return;
    }
    if (!aiPrompt.trim()) {
      setWordError("Vui lòng nhập yêu cầu soạn thảo ở bước 3.");
      return;
    }

    try {
      setIsFilling(true);
      setWordError("");
      setAiError("");

      const response = await api.post<{ values: Record<string, string> }>(
        "/Word/fill-fields",
        {
          documentTemplateId: aiTemplateId,
          documentType: aiDocumentType,
          userPrompt: aiPrompt.trim(),
          fieldValues: filledFieldValues,
        },
      );

      setFieldValues((current) => ({ ...current, ...response.data.values }));
    } catch (error) {
      console.error("Lỗi AI điền trường:", error);
      setWordError(
        axios.isAxiosError(error)
          ? (error.response?.data?.message ??
              "Không thể nhờ AI điền các trường.")
          : "Không thể nhờ AI điền các trường.",
      );
    } finally {
      setIsFilling(false);
    }
  };

  // AI soạn nội dung, điền vào mẫu .docx và tải file về.
  const handleGenerateAIWord = async () => {
    if (aiTemplateId === null) {
      setWordError("Vui lòng chọn mẫu văn bản trước khi xuất Word.");
      return;
    }

    if (!aiPrompt.trim() && !hasFieldValues) {
      setWordError("Vui lòng nhập yêu cầu hoặc điền ít nhất một trường.");
      return;
    }

    try {
      setIsGeneratingWord(true);
      setWordError("");
      setAiError("");

      const response = await api.post(
        "/Word/generate-from-ai",
        {
          documentTemplateId: aiTemplateId,
          documentType: aiDocumentType,
          userPrompt: aiPrompt.trim(),
          fieldValues: filledFieldValues,
        },
        { responseType: "blob" },
      );

      const blob = new Blob([response.data], {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = `AI_${aiDocumentType}_${new Date()
        .toISOString()
        .slice(0, 10)}.docx`;

      document.body.appendChild(link);
      link.click();
      link.remove();

      window.URL.revokeObjectURL(url);
      await loadDocuments();
    } catch (error) {
      console.error("Lỗi AI soạn và xuất Word:", error);

      let message = "Không thể tạo file Word bằng AI.";

      if (axios.isAxiosError(error)) {
        const responseData = error.response?.data;

        // API trả lỗi dạng Blob nên phải đọc thành text.
        if (responseData instanceof Blob) {
          try {
            const errorText = await responseData.text();
            const errorJson = JSON.parse(errorText);

            if (errorJson.message) {
              message = errorJson.message;
            }
          } catch {
            // Giữ message mặc định.
          }
        }
      }

      setWordError(message);
    } finally {
      setIsGeneratingWord(false);
    }
  };

  // =========================================================
  // TẢI DỮ LIỆU
  // =========================================================

  const loadTemplates = useCallback(async () => {
    try {
      setTemplatesLoading(true);

      const response = await api.get<DocumentTemplate[]>("/DocumentTemplates");

      setTemplates(response.data.filter((template) => template.isActive));
    } catch (error) {
      console.error("Không thể tải danh sách mẫu văn bản:", error);
      setTemplates([]);
    } finally {
      setTemplatesLoading(false);
    }
  }, []);

  const loadDocuments = useCallback(async () => {
    try {
      setLoading(true);

      const response = await api.get<DocumentItem[]>("/documents");

      setDocuments(response.data);
      setError("");
    } catch (error) {
      console.error("Không thể tải danh sách văn bản:", error);
      setError("Không thể tải danh sách văn bản.");
    } finally {
      setLoading(false);
    }
  }, []);

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    void loadDocuments();
    void loadTemplates();
  }, [loadDocuments, loadTemplates]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // =========================================================
  // LỌC
  // =========================================================

  const filteredDocuments = useMemo(() => {
    const keyword = searchText.trim().toLowerCase();

    return documents.filter((item) => {
      const matchesSearch = item.title.toLowerCase().includes(keyword);
      const matchesType = !filterType || item.documentType === filterType;

      return matchesSearch && matchesType;
    });
  }, [documents, searchText, filterType]);

  // Số lượng theo từng loại để hiện trên chip lọc.
  const typeCounts = useMemo(() => {
    const map: Record<string, number> = {};

    for (const item of documents) {
      map[item.documentType] = (map[item.documentType] ?? 0) + 1;
    }

    return map;
  }, [documents]);

  const filteredTemplates = useMemo(() => {
    return templates.filter((template) => {
      if (aiDocumentType === "Khác") {
        return !documentTypes
          .filter((type) => type !== "Khác")
          .includes(template.documentType);
      }

      return template.documentType === aiDocumentType;
    });
  }, [templates, aiDocumentType]);

  // =========================================================
  // MODAL TẠO / SỬA
  // =========================================================

  const handleCreate = () => {
    setEditingId(null);
    setForm({ title: "", documentType: "Thông báo", content: "" });
    setError("");
    setModalOpen(true);
  };

  const handleEdit = (item: DocumentItem) => {
    setEditingId(item.documentId);

    setForm({
      title: item.title,
      documentType: item.documentType,
      content: item.content || "",
    });

    setError("");
    setModalOpen(true);
  };

  const handleCloseModal = () => {
    if (saving) return;

    setModalOpen(false);
    setEditingId(null);
    setForm({ title: "", documentType: "Thông báo", content: "" });
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!form.title.trim()) {
      setError("Vui lòng nhập tiêu đề văn bản.");
      return;
    }

    if (!form.documentType.trim()) {
      setError("Vui lòng chọn loại văn bản.");
      return;
    }

    try {
      setSaving(true);
      setError("");

      const requestData = {
        title: form.title.trim(),
        documentType: form.documentType.trim(),
        content: form.content.trim() || null,
        documentTemplateId: null,
      };

      if (editingId === null) {
        await api.post("/documents", requestData);
      } else {
        await api.put(`/documents/${editingId}`, requestData);
      }

      setModalOpen(false);
      setEditingId(null);
      setForm({ title: "", documentType: "Thông báo", content: "" });

      await loadDocuments();
    } catch (error) {
      console.error("Không thể lưu văn bản:", error);
      setError("Không thể lưu văn bản. Vui lòng thử lại.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: DocumentItem) => {
    const confirmed = window.confirm(
      `Bạn có chắc muốn xóa văn bản "${item.title}" không?`,
    );

    if (!confirmed) return;

    try {
      setError("");
      await api.delete(`/documents/${item.documentId}`);
      await loadDocuments();
    } catch (error) {
      console.error("Không thể xóa văn bản:", error);
      setError("Không thể xóa văn bản. Vui lòng thử lại.");
    }
  };

  const handleDownloadFile = async (item: DocumentItem) => {
    try {
      setError("");

      const response = await api.get(`/documents/${item.documentId}/file`, {
        responseType: "blob",
      });

      const url = window.URL.createObjectURL(response.data as Blob);
      const link = window.document.createElement("a");

      link.href = url;
      link.download = `${item.title.replace(/[\\/:*?"<>|]/g, "_")}.docx`;

      window.document.body.appendChild(link);
      link.click();
      link.remove();

      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Không thể tải file Word:", err);
      setError("Không thể tải file Word. File có thể đã bị xóa.");
    }
  };

  const formatDate = (dateString: string) =>
    new Date(dateString).toLocaleDateString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });

  // Dòng xem trước nội dung dưới tiêu đề.
  const preview = (content: string | null) => {
    const text = (content ?? "").replace(/\s+/g, " ").trim();
    if (!text) return "Chưa có nội dung văn bản";
    return text.length > 90 ? text.slice(0, 90) + "…" : text;
  };

  const aiWordCount = aiContent.trim()
    ? aiContent.trim().split(/\s+/).length
    : 0;

  // =========================================================
  // GIAO DIỆN
  // =========================================================

  return (
    <main className="p-6">
      {/* ===================== TIÊU ĐỀ ===================== */}
      <div className="mb-6 flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
            <FileText size={23} />
          </div>

          <div>
            <h1 className="text-2xl font-bold text-slate-800">
              Quản lý văn bản
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {loading
                ? "Đang tải…"
                : `${documents.length} văn bản, ${
                    documents.filter((d) => d.hasFile).length
                  } có file Word`}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCreate}
          className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
        >
          <Plus size={19} />
          Tạo văn bản
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-5 flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>{error}</span>
          <button type="button" onClick={() => setError("")} title="Đóng">
            <X size={17} />
          </button>
        </div>
      )}

      {/* ===================== SOẠN THẢO BẰNG AI ===================== */}
      <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white">
              <Sparkles size={22} />
            </div>

            <div>
              <h2 className="text-lg font-bold text-slate-800">
                Soạn thảo văn bản bằng AI
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Chọn mẫu, điền thông tin đã biết, rồi mô tả yêu cầu.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleResetAI}
            disabled={isBusy || (!aiPrompt && !aiContent && !hasFieldValues)}
            className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 sm:self-auto"
          >
            <RotateCcw size={14} />
            Làm lại từ đầu
          </button>
        </div>

        {/* ---------- BƯỚC 1 ---------- */}
        <Step
          n={1}
          title="Chọn loại văn bản và mẫu"
          hint="Danh sách mẫu thay đổi theo loại văn bản."
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label
                htmlFor="ai-document-type"
                className="mb-1.5 block text-xs font-medium text-slate-600"
              >
                Loại văn bản
              </label>

              <select
                id="ai-document-type"
                value={aiDocumentType}
                onChange={(event) => {
                  const newDocumentType = event.target.value;

                  setAiDocumentType(newDocumentType);

                  if (aiTemplateId !== null) {
                    const currentTemplate = templates.find(
                      (template) =>
                        template.documentTemplateId === aiTemplateId,
                    );

                    if (!currentTemplate) {
                      setAiTemplateId(null);
                      clearTemplateFields();
                    } else if (newDocumentType === "Khác") {
                      const isOtherTemplate = !documentTypes
                        .filter((type) => type !== "Khác")
                        .includes(currentTemplate.documentType);

                      if (!isOtherTemplate) {
                        setAiTemplateId(null);
                        clearTemplateFields();
                      }
                    } else if (
                      currentTemplate.documentType !== newDocumentType
                    ) {
                      setAiTemplateId(null);
                      clearTemplateFields();
                    }
                  }
                }}
                disabled={isBusy}
                className={inputClass}
              >
                {documentTypes.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="ai-template-id"
                className="mb-1.5 block text-xs font-medium text-slate-600"
              >
                Mẫu văn bản
              </label>

              <select
                id="ai-template-id"
                value={aiTemplateId === null ? "" : aiTemplateId}
                onChange={(event) =>
                  void handleSelectTemplate(event.target.value)
                }
                disabled={isBusy || templatesLoading}
                className={inputClass}
              >
                <option value="">
                  {templatesLoading
                    ? "Đang tải mẫu văn bản..."
                    : filteredTemplates.length === 0
                      ? "Chưa có mẫu cho loại văn bản này"
                      : "Chọn mẫu văn bản"}
                </option>

                {filteredTemplates.map((template) => (
                  <option
                    key={template.documentTemplateId}
                    value={template.documentTemplateId}
                  >
                    {template.templateName}
                  </option>
                ))}
              </select>

              {!templatesLoading && filteredTemplates.length === 0 && (
                <p className="mt-1.5 text-xs text-amber-600">
                  Loại này chưa có mẫu. Nhờ quản trị viên thêm ở mục "Mẫu văn
                  bản", hoặc chọn loại khác.
                </p>
              )}
            </div>
          </div>
        </Step>

        {/* ---------- BƯỚC 2 (thu gọn / mở rộng được) ---------- */}
        <Step
          n={2}
          title="Điền các trường trong mẫu"
          hint={
            aiTemplateId === null
              ? "Chọn mẫu ở bước 1 để xem các trường."
              : "Không bắt buộc. Trường để trống sẽ do AI điền."
          }
          right={
            aiTemplateId !== null &&
            templateFields.length > 0 && (
              <button
                type="button"
                onClick={() => setFieldsOpen((open) => !open)}
                aria-expanded={fieldsOpen}
                aria-controls="template-fields-panel"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <span className="text-slate-400">
                  {filledCount}/{templateFields.length} đã điền
                </span>
                {fieldsOpen ? "Thu gọn" : "Mở rộng"}
                <ChevronDown
                  size={15}
                  className={`transition-transform duration-300 motion-reduce:transition-none ${
                    fieldsOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
            )
          }
        >
          {aiTemplateId === null ? (
            <p className="rounded-xl border border-dashed border-slate-300 px-4 py-3 text-sm text-slate-400">
              Chưa chọn mẫu.
            </p>
          ) : fieldsLoading ? (
            <p className="flex items-center gap-2 text-sm text-slate-500">
              <LoaderCircle size={16} className="animate-spin text-blue-600" />
              Đang đọc mẫu Word...
            </p>
          ) : templateFields.length === 0 ? (
            <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
              Mẫu này không có vùng nào cần điền.
            </p>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50">
              {/* Thanh tiến độ luôn hiện, kể cả khi đã thu gọn */}
              <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="h-1.5 min-w-24 flex-1 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all duration-300 motion-reduce:transition-none"
                    style={{
                      width: `${(filledCount / templateFields.length) * 100}%`,
                    }}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => void handleFillFields()}
                  disabled={isBusy || !hasPrompt}
                  title={
                    hasPrompt
                      ? "AI điền các trường đang trống"
                      : "Nhập yêu cầu ở bước 3 trước"
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isFilling ? (
                    <LoaderCircle size={14} className="animate-spin" />
                  ) : (
                    <Sparkles size={14} />
                  )}
                  {isFilling ? "AI đang điền..." : "AI điền trường trống"}
                </button>
              </div>

              <div id="template-fields-panel">
                <Collapse open={fieldsOpen}>
                  <div className="border-t border-slate-200 p-4">
                    {!hasPrompt && (
                      <p className="mb-3 text-xs text-slate-500">
                        Nhập yêu cầu ở bước 3 để dùng nút "AI điền trường
                        trống".
                      </p>
                    )}

                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {templateFields.map((field, index) => {
                        const filled = !!fieldValues[field.fieldId]?.trim();

                        return (
                          <div key={field.fieldId}>
                            <label
                              htmlFor={`field-${field.fieldId}`}
                              className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-600"
                            >
                              Trường {index + 1}
                              {filled && (
                                <Check size={13} className="text-green-600" />
                              )}
                            </label>

                            <p className="mb-1.5 line-clamp-2 text-xs italic text-slate-400">
                              {field.context}
                            </p>

                            <input
                              id={`field-${field.fieldId}`}
                              type="text"
                              value={fieldValues[field.fieldId] ?? ""}
                              onChange={(event) =>
                                setFieldValues((current) => ({
                                  ...current,
                                  [field.fieldId]: event.target.value,
                                }))
                              }
                              disabled={isBusy}
                              placeholder="Để trống để AI điền"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </Collapse>
              </div>
            </div>
          )}
        </Step>

        {/* ---------- BƯỚC 3 ---------- */}
        <Step
          n={3}
          title="Mô tả yêu cầu soạn thảo"
          hint={
            templateFields.length > 0
              ? `Mẫu có ${templateFields.length} trường: chỉ cần mô tả bối cảnh chung.`
              : "Nêu mục đích, thời gian, đối tượng và nội dung chính."
          }
        >
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">Bấm để chèn gợi ý:</span>

            {guide.hints.map((hint) => {
              const used = aiPrompt.includes(`${hint}:`);

              return (
                <button
                  key={hint}
                  type="button"
                  onClick={() => appendHint(hint)}
                  disabled={isBusy}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium disabled:opacity-50 ${
                    used
                      ? "bg-green-50 text-green-700 hover:bg-green-100"
                      : "bg-blue-50 text-blue-700 hover:bg-blue-100"
                  }`}
                >
                  {used ? <Check size={12} /> : <Plus size={12} />}
                  {hint}
                </button>
              );
            })}
          </div>

          <textarea
            id="ai-prompt"
            value={aiPrompt}
            onChange={(event) => setAiPrompt(event.target.value)}
            disabled={isBusy}
            rows={6}
            placeholder={`Ví dụ: ${guide.example}`}
            className="w-full resize-y rounded-xl border border-slate-300 px-4 py-3 text-sm leading-6 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100"
          />

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setAiPrompt(guide.example)}
              disabled={isBusy}
              className="text-xs font-medium text-blue-600 hover:underline disabled:opacity-50"
            >
              Dùng ví dụ mẫu cho "{aiDocumentType}"
            </button>

            <span className="text-xs text-slate-400">
              {aiPrompt.trim().length} ký tự
            </span>
          </div>

          {hasPrompt && aiPrompt.trim().length < 30 && (
            <p className="mt-1 text-xs text-amber-600">
              Yêu cầu còn ngắn. Hãy nêu thêm thời gian, đối tượng và nội dung
              chính để AI soạn chính xác hơn.
            </p>
          )}
        </Step>

        {/* ---------- BƯỚC 4 ---------- */}
        <Step n={4} title="Tạo văn bản" last>
          {aiError && (
            <div
              role="alert"
              className="mb-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {aiError}
            </div>
          )}

          {wordError && (
            <div
              role="alert"
              className="mb-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {wordError}
            </div>
          )}

          {isBusy && (
            <div
              role="status"
              className="mb-3 flex items-center gap-2 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-700"
            >
              <LoaderCircle size={16} className="animate-spin" />
              AI đang soạn, có thể mất 10–30 giây. Vui lòng không đóng trang.
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <button
                type="button"
                onClick={() => void handleGenerateAI()}
                disabled={isBusy || !canGenerateText}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isGeneratingAI ? (
                  <LoaderCircle size={17} className="animate-spin" />
                ) : (
                  <Sparkles size={17} />
                )}
                {isGeneratingAI ? "Đang tạo văn bản..." : "Tạo nội dung"}
              </button>

              <p className="mt-1.5 text-xs text-slate-500">
                {textHelp || "Xem trước dạng văn bản, chỉnh sửa rồi lưu."}
              </p>
            </div>

            <div>
              <button
                type="button"
                onClick={() => void handleGenerateAIWord()}
                disabled={isBusy || !canExportWord}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-green-600 bg-green-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isGeneratingWord ? (
                  <LoaderCircle size={17} className="animate-spin" />
                ) : (
                  <FileType2 size={17} />
                )}
                {isGeneratingWord
                  ? "Đang tạo file Word..."
                  : "Soạn và xuất Word"}
              </button>

              <p className="mt-1.5 text-xs text-slate-500">
                {wordHelp || "Điền thẳng vào mẫu .docx và tải file về máy."}
              </p>
            </div>
          </div>
        </Step>
      </section>

      {/* ===================== KẾT QUẢ AI ===================== */}
      {aiContent && (
        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex flex-col justify-between gap-3 md:flex-row md:items-center">
            <div>
              <h2 className="text-lg font-bold text-slate-800">
                Nội dung do AI tạo
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {aiWordCount} từ. Hãy kiểm tra và chỉnh sửa trước khi dùng, AI
                có thể sai sót hoặc để trống thông tin còn thiếu.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  setSummaryTarget({
                    title: selectedTemplate?.templateName ?? aiDocumentType,
                    load: () =>
                      summarizeText(
                        selectedTemplate?.templateName ?? aiDocumentType,
                        aiContent,
                      ),
                    ask: (question) =>
                      askText(
                        selectedTemplate?.templateName ?? aiDocumentType,
                        aiContent,
                        question,
                      ),
                  })
                }
                className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100"
              >
                <Sparkles size={16} />
                Tóm tắt ý chính
              </button>

              <button
                type="button"
                onClick={() => void handleCopyAI()}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied ? "Đã sao chép" : "Sao chép"}
              </button>

              <button
                type="button"
                onClick={handleSaveAiContent}
                className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Lưu vào danh sách
              </button>
            </div>
          </div>

          <textarea
            value={aiContent}
            onChange={(event) => setAiContent(event.target.value)}
            rows={20}
            className="w-full resize-y rounded-xl border border-slate-300 bg-slate-50 px-5 py-4 font-mono text-sm leading-7 outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
          />
        </section>
      )}

      {/* ===================== DANH SÁCH ===================== */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="space-y-4 border-b border-slate-200 p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="font-semibold text-slate-800">
                Danh sách văn bản
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {filteredDocuments.length} văn bản
                {(searchText || filterType) && " phù hợp bộ lọc"}
              </p>
            </div>

            <div className="relative w-full md:w-80">
              <Search
                size={18}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />

              <input
                type="text"
                value={searchText}
                onChange={(event) => setSearchText(event.target.value)}
                placeholder="Tìm theo tiêu đề..."
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-9 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />

              {searchText && (
                <button
                  type="button"
                  onClick={() => setSearchText("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  title="Xóa từ khóa"
                >
                  <X size={16} />
                </button>
              )}
            </div>
          </div>

          {/* Chip lọc theo loại, có số lượng */}
          <div className="flex flex-wrap gap-2">
            {[
              { value: "", label: "Tất cả", count: documents.length },
              ...documentTypes.map((type) => ({
                value: type,
                label: type,
                count: typeCounts[type] ?? 0,
              })),
            ].map((chip) => {
              const active = filterType === chip.value;

              return (
                <button
                  key={chip.value || "all"}
                  type="button"
                  onClick={() => setFilterType(chip.value)}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium ${
                    active
                      ? "border-blue-600 bg-blue-600 text-white"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {chip.label}
                  <span className={active ? "text-blue-100" : "text-slate-400"}>
                    {chip.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 px-5 py-16 text-sm text-slate-500">
            <LoaderCircle size={20} className="animate-spin text-blue-600" />
            Đang tải danh sách văn bản...
          </div>
        ) : filteredDocuments.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-5 py-16 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-400">
              <FileText size={26} />
            </div>

            <h3 className="font-semibold text-slate-700">
              {documents.length === 0
                ? "Chưa có văn bản nào"
                : "Không tìm thấy văn bản phù hợp"}
            </h3>

            <p className="mt-1 text-sm text-slate-500">
              {documents.length === 0
                ? "Soạn bằng AI ở trên hoặc tạo thủ công."
                : "Thử đổi từ khóa hoặc bỏ lọc loại văn bản."}
            </p>

            {documents.length === 0 ? (
              <button
                type="button"
                onClick={handleCreate}
                className="mt-4 flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                <Plus size={17} />
                Tạo văn bản
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSearchText("");
                  setFilterType("");
                }}
                className="mt-4 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Xóa bộ lọc
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[800px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <th className="px-5 py-3 font-medium">Tiêu đề</th>
                  <th className="px-5 py-3 font-medium">Loại</th>
                  <th className="px-5 py-3 font-medium">Ngày tạo</th>
                  <th className="px-5 py-3 font-medium">Cập nhật</th>
                  <th className="px-5 py-3 text-right font-medium">Thao tác</th>
                </tr>
              </thead>

              <tbody>
                {filteredDocuments.map((item) => (
                  <tr
                    key={item.documentId}
                    className="border-b border-slate-100 last:border-0 hover:bg-slate-50"
                  >
                    <td className="max-w-md px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                          <FileText size={18} />
                        </div>

                        <div className="min-w-0">
                          <p className="flex items-center gap-2 font-medium text-slate-700">
                            <span className="truncate">{item.title}</span>
                            {item.hasFile && (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded bg-green-50 px-1.5 py-0.5 text-[11px] font-medium text-green-700">
                                <FileType2 size={11} />
                                Word
                              </span>
                            )}
                          </p>

                          <p className="mt-1 truncate text-xs text-slate-400">
                            {preview(item.content)}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-5 py-4">
                      <TypeBadge type={item.documentType} />
                    </td>

                    <td className="px-5 py-4 text-slate-500">
                      {formatDate(item.createdAt)}
                    </td>

                    <td className="px-5 py-4 text-slate-500">
                      {item.updatedAt ? formatDate(item.updatedAt) : "—"}
                    </td>

                    <td className="px-5 py-4">
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setSummaryTarget({
                              title: item.title,
                              load: () => summarizeDocument(item.documentId),
                              ask: (question) =>
                                askDocument(item.documentId, question),
                            })
                          }
                          disabled={!item.content?.trim()}
                          className="rounded-lg p-2 text-slate-500 hover:bg-blue-50 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-30"
                          title={
                            item.content?.trim()
                              ? "Tóm tắt ý chính"
                              : "Văn bản chưa có nội dung"
                          }
                        >
                          <Sparkles size={17} />
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/reports?documentId=${item.documentId}`)
                          }
                          disabled={!item.content?.trim() && !item.hasFile}
                          className="rounded-lg p-2 text-slate-500 hover:bg-blue-50 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-30"
                          title="Tạo PowerPoint"
                        >
                          <Presentation size={17} />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleEdit(item)}
                          className="rounded-lg p-2 text-slate-500 hover:bg-blue-50 hover:text-blue-600"
                          title="Sửa văn bản"
                        >
                          <Pencil size={17} />
                        </button>

                        {item.hasFile && (
                          <button
                            type="button"
                            onClick={() => void handleDownloadFile(item)}
                            className="rounded-lg p-2 text-slate-500 hover:bg-green-50 hover:text-green-600"
                            title="Tải file Word"
                          >
                            <Download size={17} />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => void handleDelete(item)}
                          className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"
                          title="Xóa văn bản"
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ===================== MODAL TẠO / SỬA ===================== */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-800">
                  {editingId === null ? "Tạo văn bản" : "Chỉnh sửa văn bản"}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Nhập thông tin văn bản.
                </p>
              </div>

              <button
                type="button"
                onClick={handleCloseModal}
                disabled={saving}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5 p-6">
              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                >
                  {error}
                </div>
              )}

              <div>
                <label
                  htmlFor="document-title"
                  className="mb-2 block text-sm font-medium text-slate-700"
                >
                  Tiêu đề
                </label>

                <input
                  id="document-title"
                  type="text"
                  value={form.title}
                  onChange={(event) =>
                    setForm({ ...form, title: event.target.value })
                  }
                  placeholder="Nhập tiêu đề văn bản"
                  disabled={saving}
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="document-type"
                  className="mb-2 block text-sm font-medium text-slate-700"
                >
                  Loại văn bản
                </label>

                <select
                  id="document-type"
                  value={form.documentType}
                  onChange={(event) =>
                    setForm({ ...form, documentType: event.target.value })
                  }
                  disabled={saving}
                  className={inputClass}
                >
                  {documentTypes.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="document-content"
                  className="mb-2 block text-sm font-medium text-slate-700"
                >
                  Nội dung
                </label>

                <textarea
                  id="document-content"
                  value={form.content}
                  onChange={(event) =>
                    setForm({ ...form, content: event.target.value })
                  }
                  placeholder="Nhập nội dung văn bản..."
                  rows={10}
                  disabled={saving}
                  className={`${inputClass} resize-y leading-6`}
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-200 pt-5">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  disabled={saving}
                  className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Hủy
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving && (
                    <LoaderCircle size={16} className="animate-spin" />
                  )}
                  {saving
                    ? "Đang lưu..."
                    : editingId === null
                      ? "Tạo văn bản"
                      : "Lưu thay đổi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {summaryTarget && (
        <SummaryModal
          title={summaryTarget.title}
          load={summaryTarget.load}
          ask={summaryTarget.ask}
          onClose={() => setSummaryTarget(null)}
        />
      )}
    </main>
  );
}

export default Documents;
