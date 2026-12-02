import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Check,
  FileUp,
  LoaderCircle,
  Presentation,
  Sparkles,
  X,
} from "lucide-react";

import api from "../services/api";
import { getApiMessage } from "../services/emailService";
import { extractFileText } from "../services/presentationService";
import UploadSummaryPanel from "../components/documents/UploadSummaryPanel";
import type { PptSource } from "../components/documents/UploadSummaryPanel";
import PresentationBuilder from "../components/presentation/PresentationBuilder";
import type { BuilderStatus } from "../components/presentation/PresentationBuilder";

type DocItem = {
  documentId: number;
  title: string;
  content: string | null;
  hasFile?: boolean;
};

type Tab = "summary" | "ppt";

const STEPS = ["Chọn nguồn", "Tạo dàn ý bằng AI", "Tải file PowerPoint"];

function Reports() {
  const [params] = useSearchParams();
  const initialId = Number(params.get("documentId")) || null;

  // Từ nút "Tạo PowerPoint" ở trang Văn bản thì mở thẳng tab PPT.
  const [tab, setTab] = useState<Tab>(initialId ? "ppt" : "summary");

  const [docs, setDocs] = useState<DocItem[]>([]);
  const [source, setSource] = useState<PptSource | null>(null);
  const [other, setOther] = useState("");

  const [status, setStatus] = useState<BuilderStatus>("idle");
  const [notice, setNotice] = useState("");
  const [highlight, setHighlight] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");

  const builderRef = useRef<HTMLElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const scrollToBuilder = useCallback(() => {
    builderRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    setHighlight(true);
    setTimeout(() => setHighlight(false), 2500);
  }, []);

  // Chọn nguồn PPT: đặt nguồn, chuyển sang tab PPT và cuộn tới phần tạo.
  const chooseSource = useCallback(
    (next: PptSource) => {
      setSource(next);
      setStatus("idle");
      setTab("ppt");
      setNotice(`Đã chọn nguồn: ${next.title}`);
      setTimeout(scrollToBuilder, 300);
    },
    [scrollToBuilder],
  );

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const loadDocs = async () => {
    try {
      const response = await api.get<DocItem[]>("/documents");
      setDocs(response.data);
      return response.data;
    } catch {
      return [];
    }
  };

  useEffect(() => {
    async function init() {
      const list = await loadDocs();
      const found = initialId && list.find((d) => d.documentId === initialId);
      if (found) {
        chooseSource({ title: found.title, documentId: found.documentId });
      }
    }
    void init();
  }, [initialId, chooseSource]);

  // Nguồn: file tải lên (chỉ đọc chữ, không gọi AI).
  const handleUploadSource = async (file: File) => {
    setUploading(true);
    setUploadError("");

    try {
      const result = await extractFileText(file);
      chooseSource({
        title: result.fileName.replace(/\.[^.]+$/, ""),
        content: result.text,
      });
    } catch (err) {
      setUploadError(getApiMessage(err, "Không thể đọc file."));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const currentStep = !source ? 0 : status === "outline" ? 2 : 1;

  const tabClass = (active: boolean) =>
    `inline-flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-semibold ${
      active
        ? "border-blue-600 text-blue-700"
        : "border-transparent text-slate-500 hover:text-slate-800"
    }`;

  return (
    <main className="p-6">
      {/* ===== Thông báo nổi ===== */}
      {notice && (
        <div
          role="status"
          className="toast-slide-in fixed right-5 top-20 z-[90] flex w-80 items-start gap-3 rounded-xl border border-green-200 bg-white p-4 shadow-2xl"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-green-100 text-green-600">
            <Check size={18} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-800">{notice}</p>
            <button
              type="button"
              onClick={scrollToBuilder}
              className="mt-1 text-xs font-medium text-blue-600 hover:underline"
            >
              Đến phần tạo PowerPoint ↓
            </button>
          </div>
          <button
            type="button"
            onClick={() => setNotice("")}
            className="text-slate-400 hover:text-slate-600"
          >
            <X size={16} />
          </button>
        </div>
      )}

      <div className="mb-6 flex items-center gap-3">
        <div className="rounded-xl bg-blue-100 p-3 text-blue-600">
          <Presentation size={26} />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-slate-800">
            Tóm tắt &amp; PowerPoint
          </h1>
          <p className="text-sm text-slate-500">
            Hai chức năng độc lập: tóm tắt tài liệu, và tạo slide báo cáo.
          </p>
        </div>
      </div>

      {/* ===== Tab ===== */}
      <div className="mb-6 flex border-b border-slate-200">
        <button
          type="button"
          onClick={() => setTab("summary")}
          className={tabClass(tab === "summary")}
        >
          <Sparkles size={16} />
          Tóm tắt
        </button>
        <button
          type="button"
          onClick={() => setTab("ppt")}
          className={tabClass(tab === "ppt")}
        >
          <Presentation size={16} />
          Tạo PowerPoint
        </button>
      </div>

      {/* ===== TAB TÓM TẮT (dùng hidden để giữ kết quả khi đổi tab) ===== */}
      <div className={tab === "summary" ? "" : "hidden"}>
        <UploadSummaryPanel
          onSaved={async () => {
            await loadDocs();
          }}
          onPickSource={chooseSource}
        />
      </div>

      {/* ===== TAB TẠO PPT ===== */}
      <div className={tab === "ppt" ? "" : "hidden"}>
        {/* Thanh các bước */}
        <ol className="sticky top-16 z-20 mb-6 flex items-center gap-2 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-sm backdrop-blur">
          {STEPS.map((label, index) => {
            const done = index < currentStep;
            const active = index === currentStep;

            return (
              <li key={label} className="flex flex-1 items-center gap-2">
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    done
                      ? "bg-green-600 text-white"
                      : active
                        ? "bg-blue-600 text-white ring-4 ring-blue-100"
                        : "bg-slate-200 text-slate-500"
                  }`}
                >
                  {done ? <Check size={14} /> : index + 1}
                </span>
                <span
                  className={`truncate text-xs font-medium sm:text-sm ${
                    active ? "text-blue-700" : "text-slate-500"
                  }`}
                >
                  {label}
                </span>
                {index < STEPS.length - 1 && (
                  <span className="mx-1 hidden h-px flex-1 bg-slate-200 sm:block" />
                )}
              </li>
            );
          })}
        </ol>

        {/* Nguồn 1: file tải lên */}
        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-slate-800">Từ file tải lên</h2>
          <p className="mt-1 text-sm text-slate-500">
            Dùng thẳng nội dung file để lập dàn ý, không cần tóm tắt trước.
          </p>

          <input
            ref={fileRef}
            type="file"
            accept=".docx,.pdf,.txt,.md,.csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleUploadSource(file);
            }}
          />

          {uploadError && (
            <div
              role="alert"
              className="mt-3 flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              <span>{uploadError}</span>
              <button type="button" onClick={() => setUploadError("")}>
                <X size={16} />
              </button>
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {uploading ? (
                <LoaderCircle size={16} className="animate-spin" />
              ) : (
                <FileUp size={16} />
              )}
              {uploading ? "Đang đọc file..." : "Chọn file"}
            </button>
            <span className="text-xs text-slate-500">
              Hỗ trợ .docx, .pdf, .txt, .md, .csv — tối đa 10 MB
            </span>
          </div>
        </section>

        {/* Nguồn 2: văn bản đã lưu */}
        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-slate-800">
            Từ văn bản đã lưu
          </h2>
          <select
            value={source?.documentId ?? ""}
            onChange={(e) => {
              const d = docs.find(
                (x) => x.documentId === Number(e.target.value),
              );
              if (d) chooseSource({ title: d.title, documentId: d.documentId });
            }}
            className="mt-3 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          >
            <option value="">Chọn văn bản...</option>
            {docs
              .filter((d) => d.content?.trim() || d.hasFile)
              .map((d) => (
                <option key={d.documentId} value={d.documentId}>
                  {d.title}
                </option>
              ))}
          </select>
        </section>

        {/* Nguồn 3: dữ liệu khác */}
        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-slate-800">Từ dữ liệu khác</h2>
          <textarea
            rows={4}
            value={other}
            onChange={(e) => setOther(e.target.value)}
            placeholder="Dán số liệu, ghi chú, nội dung báo cáo... (tối thiểu 50 ký tự)"
            className="mt-3 w-full resize-y rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
          <button
            type="button"
            disabled={other.trim().length < 50}
            onClick={() =>
              chooseSource({ title: "Báo cáo", content: other.trim() })
            }
            className="mt-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Dùng dữ liệu này làm nguồn
          </button>
        </section>

        {/* Tạo PPT */}
        <section
          ref={builderRef}
          className={`scroll-mt-40 rounded-2xl border bg-white p-6 shadow-sm transition-all duration-500 ${
            highlight
              ? "border-blue-500 ring-4 ring-blue-200"
              : "border-slate-200"
          }`}
        >
          <h2 className="text-lg font-bold text-slate-800">
            Tạo bài thuyết trình
          </h2>
          {source ? (
            <>
              <p className="mb-4 mt-1 text-sm text-slate-500">
                Nguồn: <b>{source.title}</b>
              </p>
              <PresentationBuilder
                key={`${source.documentId ?? "c"}-${source.title}`}
                title={source.title}
                documentId={source.documentId}
                content={source.content}
                onStatusChange={setStatus}
              />
            </>
          ) : (
            <p className="mt-2 rounded-xl bg-slate-50 p-4 text-center text-sm text-slate-500">
              Hãy chọn một nguồn ở phía trên để bắt đầu.
            </p>
          )}
        </section>
      </div>
    </main>
  );
}

export default Reports;
