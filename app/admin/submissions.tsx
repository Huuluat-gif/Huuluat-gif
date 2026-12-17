"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  CircleAlert,
  Download,
  ExternalLink,
  FileText,
  LoaderCircle,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import styles from "./admin.module.css";

type SubmissionStatus = "pending" | "received" | "published" | "rejected";

type SubmissionItem = {
  id: string;
  userId: string;
  userName: string;
  userEmail?: string;
  title: string;
  author: string;
  category: string;
  language: string;
  note: string;
  submissionType: "file" | "link" | "both";
  hasFile: boolean;
  fileName: string;
  fileType: string;
  fileBytes: number;
  externalUrl: string;
  status: SubmissionStatus;
  adminNote: string;
  publishedBookId: string;
  createdAt: string;
  updatedAt: string;
};

type SubmissionsResponse = {
  submissions: SubmissionItem[];
  counts: {
    total: number;
    pending: number;
    received: number;
    published: number;
    rejected: number;
    totalMB: number;
  };
};

const STATUS_META: Record<SubmissionStatus, { label: string; bg: string; color: string }> = {
  pending: { label: "⏳ Chờ duyệt", bg: "rgba(217, 119, 6, 0.14)", color: "#b45309" },
  received: { label: "✅ Đã nhận", bg: "rgba(15, 118, 110, 0.14)", color: "#0f766e" },
  published: { label: "📚 Đã tạo nháp / Lên kệ", bg: "rgba(22, 163, 74, 0.14)", color: "#15803d" },
  rejected: { label: "✕ Từ chối", bg: "rgba(185, 28, 28, 0.12)", color: "#b91c1c" },
};

const CAT_LABELS: Record<string, string> = {
  marketing: "Marketing & Bán hàng",
  kinhte: "Kinh tế & Đầu tư",
  kynang: "Kỹ năng sống",
  tamly: "Tâm lý học",
  triethoc: "Triết học",
  tieusu: "Tiểu sử & Hồi ký",
  suckhoe: "Sức khỏe & Y học",
  thieunhi: "Thiếu nhi & Gia đình",
  phapluat: "Pháp luật & Chính trị",
  ngoaingu: "Ngoại ngữ",
  lichsu: "Lịch sử & Văn hóa",
  khoahoc: "Khoa học & Công nghệ",
  vanhocvn: "Văn học Việt Nam",
  vanhocqt: "Văn học Quốc tế",
  tieuthuyet: "Tiểu thuyết",
  kiemhiep: "Kiếm hiệp & Tiên hiệp",
  ngontinh: "Ngôn tình",
  truyentranh: "Truyện tranh",
  tamlinh: "Tâm linh & Thiền",
  trinhtham: "Trinh thám",
  dacbiet: "Tuyển chọn đặc biệt",
};

function fmtTime(iso?: string): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      dateStyle: "short",
      timeStyle: "short",
      timeZone: "Asia/Ho_Chi_Minh",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function fmtSize(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

async function req<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    credentials: "same-origin",
    cache: "no-store",
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
  const data = await res.json().catch(() => ({ error: "Máy chủ chưa phản hồi hợp lệ." }));
  if (!res.ok) {
    throw new Error(
      typeof data.error === "string"
        ? data.error
        : data.error?.message || data.message || `Lỗi máy chủ (HTTP ${res.status}).`
    );
  }
  return data as T;
}

export function SubmissionsPanel({
  onCountChange,
  onPromoted,
}: {
  onCountChange?: (pending: number) => void;
  onPromoted?: () => void;
}) {
  const [items, setItems] = useState<SubmissionItem[]>([]);
  const [counts, setCounts] = useState({
    total: 0,
    pending: 0,
    received: 0,
    published: 0,
    rejected: 0,
    totalMB: 0,
  });
  const [filter, setFilter] = useState<"all" | SubmissionStatus>("all");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string>("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await req<SubmissionsResponse>("/api/admin/submissions");
      setItems(data.submissions || []);
      setCounts(data.counts);
      onCountChange?.(data.counts.pending);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [onCountChange]);

  useEffect(() => {
    void load();
  }, [load]);

  async function downloadFile(item: SubmissionItem) {
    setBusyId(item.id);
    setError("");
    setNotice("");
    try {
      const res = await req<{ url: string; filename: string }>(`/api/admin/submissions/${item.id}`);
      const a = document.createElement("a");
      a.href = res.url;
      a.download = res.filename;
      a.rel = "noopener noreferrer";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setNotice(`⬇️ Đang tải tệp “${res.filename}” về máy của bạn.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId("");
    }
  }

  async function updateStatus(item: SubmissionItem, status: SubmissionStatus) {
    setBusyId(item.id);
    setError("");
    setNotice("");
    try {
      await req(`/api/admin/submissions/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setNotice(`Đã cập nhật trạng thái “${item.title}” → ${STATUS_META[status].label}.`);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId("");
    }
  }

  async function promoteToDraft(item: SubmissionItem) {
    setBusyId(item.id);
    setError("");
    setNotice("");
    try {
      const res = await req<{ bookId: string; alreadyPromoted?: boolean }>(
        `/api/admin/submissions/${item.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ action: "promote-draft" }),
        }
      );
      setNotice(
        res.alreadyPromoted
          ? `Cuốn “${item.title}” đã có trong mục Sách & Ebook (${res.bookId}).`
          : `📚 Đã tạo nháp sách “${item.title}” trong mục Sách & Ebook! Bạn có thể vào Sách & Ebook để gắn ảnh bìa rồi bấm Xuất bản.`
      );
      await load();
      onPromoted?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId("");
    }
  }

  async function removeSubmission(item: SubmissionItem) {
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        `Xóa mục chia sẻ “${item.title}”${item.hasFile ? " và dọn luôn tệp khỏi Cloudflare R2" : ""}?`
      )
    ) {
      return;
    }
    setBusyId(item.id);
    setError("");
    setNotice("");
    try {
      const res = await req<{ r2Deleted: number }>(`/api/admin/submissions/${item.id}`, {
        method: "DELETE",
      });
      setNotice(
        res.r2Deleted > 0
          ? `🗑️ Đã xóa “${item.title}” và dọn sạch tệp khỏi Cloudflare R2.`
          : `🗑️ Đã xóa “${item.title}” khỏi danh sách chờ.`
      );
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId("");
    }
  }

  const visible = filter === "all" ? items : items.filter((it) => it.status === filter);

  return (
    <section className={styles.panel} aria-label="Hàng chờ Ebook độc giả chia sẻ">
      <div className={styles.pageHeading} style={{ marginBottom: 18 }}>
        <div>
          <p className={styles.eyebrow}>CỘNG ĐỒNG ĐÓNG GÓP SÁCH</p>
          <h1>Ebook độc giả chia sẻ</h1>
          <p>
            Nhận file PDF / EPUB (tối đa 50 MB) hoặc link Google Drive từ bạn đọc. Bạn có thể tải về
            máy riêng, tạo nháp đăng lên thư viện hoặc xóa sạch khỏi R2.
          </p>
        </div>
        <button
          type="button"
          className={styles.secondary}
          onClick={() => void load()}
          disabled={loading}
        >
          <RefreshCw size={15} className={loading ? styles.spin : ""} /> Làm mới
        </button>
      </div>

      <div className={styles.kpiGrid4} style={{ marginBottom: 16 }}>
        <div className={styles.kpiCard}>
          <small>Chờ duyệt</small>
          <strong>{counts.pending}</strong>
          <span>Ebook mới gửi</span>
        </div>
        <div className={styles.kpiCard}>
          <small>Đã nhận về kho</small>
          <strong>{counts.received}</strong>
          <span>Đã lưu / xử lý</span>
        </div>
        <div className={styles.kpiCard}>
          <small>Đã tạo nháp lên kệ</small>
          <strong>{counts.published}</strong>
          <span>Đưa vào Sách &amp; Ebook</span>
        </div>
        <div className={styles.kpiCard}>
          <small>Dung lượng R2 đóng góp</small>
          <strong>{counts.totalMB} MB</strong>
          <span>Tự dọn khi bấm Xóa</span>
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
        {(
          [
            ["all", `Tất cả (${counts.total})`],
            ["pending", `Chờ duyệt (${counts.pending})`],
            ["received", `Đã nhận (${counts.received})`],
            ["published", `Đã lên kệ (${counts.published})`],
            ["rejected", `Từ chối (${counts.rejected})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={filter === key ? styles.primary : styles.secondary}
            onClick={() => setFilter(key)}
            style={{ padding: "8px 14px", fontSize: 13 }}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div className={styles.notice} role="alert" style={{ background: "rgba(185,28,28,0.1)", color: "#991b1b", marginBottom: 14 }}>
          <CircleAlert size={18} />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className={styles.notice} role="status" style={{ background: "rgba(22,163,74,0.1)", color: "#166534", marginBottom: 14 }}>
          <CheckCircle2 size={18} />
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "28px 0" }}>
          <LoaderCircle size={20} className={styles.spin} />
          <span>Đang tải danh sách ebook đóng góp…</span>
        </div>
      ) : visible.length === 0 ? (
        <div
          style={{
            padding: "36px 20px",
            textAlign: "center",
            borderRadius: 16,
            border: "1px dashed rgba(0,0,0,0.16)",
          }}
        >
          <Upload size={28} style={{ opacity: 0.45, marginBottom: 8 }} />
          <p style={{ margin: 0, fontWeight: 600 }}>Chưa có ebook đóng góp nào trong mục này</p>
          <p style={{ margin: "6px 0 0", opacity: 0.72, fontSize: 13 }}>
            Khi bạn đọc bấm “Chia sẻ Ebook” trên trang chính, file và link họ gửi sẽ xuất hiện ngay tại đây.
          </p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {visible.map((item) => {
            const st = STATUS_META[item.status] || STATUS_META.pending;
            const isBusy = busyId === item.id;
            const isPdf = item.hasFile && item.fileName.toLowerCase().endsWith(".pdf");
            const isEpub = item.hasFile && item.fileName.toLowerCase().endsWith(".epub");
            return (
              <article
                key={item.id}
                style={{
                  border: "1px solid rgba(0,0,0,0.1)",
                  borderRadius: 16,
                  padding: "16px 18px",
                  background: "var(--surface, #fff)",
                  display: "grid",
                  gap: 10,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong style={{ fontSize: 16 }}>{item.title}</strong>
                      <span
                        style={{
                          padding: "3px 10px",
                          borderRadius: 999,
                          fontSize: 12,
                          fontWeight: 600,
                          background: st.bg,
                          color: st.color,
                        }}
                      >
                        {st.label}
                      </span>
                      {item.hasFile && (
                        <span
                          style={{
                            padding: "3px 9px",
                            borderRadius: 999,
                            fontSize: 12,
                            fontWeight: 600,
                            background: "rgba(37, 99, 235, 0.1)",
                            color: "#1d4ed8",
                          }}
                        >
                          {isEpub ? "EPUB" : "PDF"} · {fmtSize(item.fileBytes)}
                        </span>
                      )}
                      {item.externalUrl && (
                        <span
                          style={{
                            padding: "3px 9px",
                            borderRadius: 999,
                            fontSize: 12,
                            fontWeight: 600,
                            background: "rgba(124, 58, 237, 0.1)",
                            color: "#6d28d9",
                          }}
                        >
                          Link ngoài
                        </span>
                      )}
                    </div>
                    <p style={{ margin: "5px 0 0", fontSize: 13.5, opacity: 0.8 }}>
                      Tác giả: <strong>{item.author || "Chưa rõ"}</strong> · Thể loại:{" "}
                      <strong>{CAT_LABELS[item.category] || item.category}</strong> ·{" "}
                      {item.language === "en" ? "Tiếng Anh" : "Tiếng Việt"}
                    </p>
                    <p style={{ margin: "4px 0 0", fontSize: 12.5, opacity: 0.72 }}>
                      Người gửi: <strong>{item.userName}</strong>
                      {item.userEmail ? ` (${item.userEmail})` : ""} · {fmtTime(item.createdAt)}
                    </p>
                  </div>
                </div>

                {item.note && (
                  <p
                    style={{
                      margin: 0,
                      padding: "9px 12px",
                      borderRadius: 10,
                      background: "rgba(0,0,0,0.035)",
                      fontSize: 13,
                    }}
                  >
                    💬 {item.note}
                  </p>
                )}

                {item.hasFile && (
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, opacity: 0.8 }}>
                    <FileText size={14} />
                    <span>{item.fileName}</span>
                  </div>
                )}

                {item.externalUrl && (
                  <a
                    href={item.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      fontSize: 13,
                      color: "#1d4ed8",
                      wordBreak: "break-all",
                    }}
                  >
                    <ExternalLink size={14} /> {item.externalUrl}
                  </a>
                )}

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", paddingTop: 4 }}>
                  {item.hasFile && (
                    <button
                      type="button"
                      className={styles.primary}
                      disabled={isBusy}
                      onClick={() => void downloadFile(item)}
                      style={{ padding: "8px 13px", fontSize: 13 }}
                    >
                      <Download size={14} /> Tải file về máy
                    </button>
                  )}
                  {item.externalUrl && (
                    <a
                      href={item.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.secondary}
                      style={{ padding: "8px 13px", fontSize: 13, textDecoration: "none" }}
                    >
                      <ExternalLink size={14} /> Mở link
                    </a>
                  )}
                  {isPdf && !item.publishedBookId && (
                    <button
                      type="button"
                      className={styles.secondary}
                      disabled={isBusy}
                      onClick={() => void promoteToDraft(item)}
                      style={{ padding: "8px 13px", fontSize: 13 }}
                    >
                      <BookOpen size={14} /> Tạo nháp lên Thư viện
                    </button>
                  )}
                  {item.status === "pending" && (
                    <button
                      type="button"
                      className={styles.secondary}
                      disabled={isBusy}
                      onClick={() => void updateStatus(item, "received")}
                      style={{ padding: "8px 13px", fontSize: 13 }}
                    >
                      <CheckCircle2 size={14} /> Đánh dấu Đã nhận
                    </button>
                  )}
                  {item.status !== "rejected" && item.status !== "published" && (
                    <button
                      type="button"
                      className={styles.secondary}
                      disabled={isBusy}
                      onClick={() => void updateStatus(item, "rejected")}
                      style={{ padding: "8px 13px", fontSize: 13 }}
                    >
                      Từ chối
                    </button>
                  )}
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={isBusy}
                    onClick={() => void removeSubmission(item)}
                    style={{
                      padding: "8px 13px",
                      fontSize: 13,
                      color: "#b91c1c",
                      borderColor: "rgba(185,28,28,0.28)",
                    }}
                  >
                    <Trash2 size={14} /> {item.hasFile ? "Xóa & dọn R2" : "Xóa"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
