import { z } from 'zod';
import { getSQL } from './db';
import { HttpError } from './api';
import { safeOriginalName } from './assets';

export const MAX_SUBMISSION_BYTES = 50 * 1024 * 1024; // 50 MB max per reader submission

export const SUBMISSION_CATEGORIES = [
  'marketing',
  'kinhte',
  'kynang',
  'tamly',
  'triethoc',
  'tieusu',
  'suckhoe',
  'thieunhi',
  'phapluat',
  'ngoaingu',
  'lichsu',
  'khoahoc',
  'vanhocvn',
  'vanhocqt',
  'tieuthuyet',
  'kiemhiep',
  'ngontinh',
  'truyentranh',
  'tamlinh',
  'trinhtham',
  'dacbiet',
] as const;

export type SubmissionStatus = 'pending' | 'received' | 'published' | 'rejected';

export interface SubmissionRow {
  id: string;
  user_id: string;
  user_name: string;
  user_email: string;
  title: string;
  author: string;
  category: string;
  language: string;
  note: string;
  submission_type: 'file' | 'link' | 'both';
  file_pathname: string;
  file_name: string;
  file_type: string;
  file_bytes: number | string;
  external_url: string;
  status: SubmissionStatus;
  admin_note: string;
  published_book_id: string;
  created_at: string;
  updated_at: string;
}

let tableReady: Promise<void> | null = null;

export function ensureSubmissionsTable(): Promise<void> {
  if (!tableReady) {
    tableReady = (async () => {
      const sql = getSQL();
      await sql`
        CREATE TABLE IF NOT EXISTS lowf_book_submissions (
          id uuid PRIMARY KEY,
          user_id text NOT NULL,
          user_name text NOT NULL DEFAULT '',
          user_email text NOT NULL DEFAULT '',
          title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
          author text NOT NULL DEFAULT '',
          category text NOT NULL DEFAULT 'kynang',
          language text NOT NULL DEFAULT 'vi',
          note text NOT NULL DEFAULT '',
          submission_type text NOT NULL CHECK (submission_type IN ('file','link','both')),
          file_pathname text NOT NULL DEFAULT '',
          file_name text NOT NULL DEFAULT '',
          file_type text NOT NULL DEFAULT '',
          file_bytes bigint NOT NULL DEFAULT 0,
          external_url text NOT NULL DEFAULT '',
          status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','received','published','rejected')),
          admin_note text NOT NULL DEFAULT '',
          published_book_id text NOT NULL DEFAULT '',
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS lowf_book_submissions_status_idx
        ON lowf_book_submissions (status, created_at DESC)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS lowf_book_submissions_user_idx
        ON lowf_book_submissions (user_id, created_at DESC)
      `;
    })().catch((err) => {
      tableReady = null;
      throw err;
    });
  }
  return tableReady;
}

export function resolveSubmissionFileSpec(originalName: string, rawContentType: string): {
  ext: 'pdf' | 'epub';
  contentType: string;
  safeName: string;
} {
  const safeName = safeOriginalName(originalName || '');
  const extMatch = safeName.toLowerCase().match(/\.([a-z0-9]+)$/);
  const ext = extMatch?.[1] || '';
  const type = String(rawContentType || '').split(';')[0].trim().toLowerCase();

  if (ext === 'pdf' || (type === 'application/pdf' && !ext)) {
    if (type && type !== 'application/pdf' && type !== 'application/octet-stream') {
      throw new HttpError(400, 'Tệp PDF chưa đúng định dạng hợp lệ.');
    }
    return {
      ext: 'pdf',
      contentType: 'application/pdf',
      safeName: safeName || 'ebook.pdf',
    };
  }

  if (ext === 'epub' || type === 'application/epub+zip') {
    if (
      type &&
      type !== 'application/epub+zip' &&
      type !== 'application/octet-stream' &&
      type !== 'application/zip' &&
      type !== 'application/x-epub+zip'
    ) {
      throw new HttpError(400, 'Tệp EPUB chưa đúng định dạng hợp lệ.');
    }
    return {
      ext: 'epub',
      contentType: 'application/epub+zip',
      safeName: safeName || 'ebook.epub',
    };
  }

  throw new HttpError(400, 'Chỉ hỗ trợ chia sẻ tệp định dạng PDF hoặc EPUB (tối đa 50 MB).');
}

const UUID_FILE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(pdf|epub)$/i;

export function assertSubmissionPath(pathname: string, userId: string): 'pdf' | 'epub' {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(userId)) {
    throw new HttpError(400, 'Định danh tài khoản không hợp lệ.');
  }
  if (!pathname || pathname.includes('..') || pathname.startsWith('/')) {
    throw new HttpError(400, 'Đường dẫn tệp chia sẻ không hợp lệ.');
  }
  const prefix = `r2/lowf/submissions/${userId}/`;
  if (!pathname.startsWith(prefix)) {
    throw new HttpError(403, 'Tệp tải lên không thuộc phiên tài khoản của bạn.');
  }
  const basename = pathname.slice(prefix.length);
  const match = basename.match(UUID_FILE_RE);
  if (!match) {
    throw new HttpError(400, 'Tên tệp lưu trữ không đúng định dạng PDF/EPUB.');
  }
  return match[1].toLowerCase() as 'pdf' | 'epub';
}

export function normalizeShareUrl(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new HttpError(400, 'Đường dẫn chia sẻ chưa hợp lệ. Hãy dán link đầy đủ bắt đầu bằng https://');
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    throw new HttpError(400, 'Đường dẫn chia sẻ cần sử dụng giao thức HTTPS an toàn.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^(?:127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[::1\])/.test(host)
  ) {
    throw new HttpError(400, 'Đường dẫn chia sẻ không được trỏ tới địa chỉ nội bộ.');
  }
  return parsed.href.slice(0, 600);
}

export function buildAttachmentHeader(name: string, ext: string): { header: string; filename: string } {
  const baseRaw = String(name || 'ebook')
    .replace(/\.(pdf|epub)$/i, '')
    .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
  const utf8Base = baseRaw || 'lowf-shared-ebook';
  const asciiBase =
    utf8Base
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, (c) => (c === 'Đ' ? 'D' : 'd'))
      .replace(/[^a-zA-Z0-9._ -]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'lowf-shared-ebook';
  const filename = `${utf8Base}.${ext}`;
  const asciiFilename = `${asciiBase}.${ext}`;
  const encoded = encodeURIComponent(filename).replace(/['()*]/g, (c) =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return {
    filename,
    header: `attachment; filename="${asciiFilename}"; filename*=UTF-8''${encoded}`,
  };
}

export function serializeSubmission(row: SubmissionRow, includeEmail = false) {
  return {
    id: row.id,
    userId: row.user_id,
    userName: row.user_name || 'Bạn đọc',
    ...(includeEmail ? { userEmail: row.user_email || '' } : {}),
    title: row.title,
    author: row.author || '',
    category: row.category || 'kynang',
    language: row.language || 'vi',
    note: row.note || '',
    submissionType: row.submission_type,
    hasFile: Boolean(row.file_pathname),
    fileName: row.file_name || '',
    fileType: row.file_type || '',
    fileBytes: Number(row.file_bytes || 0),
    externalUrl: row.external_url || '',
    status: row.status,
    adminNote: row.admin_note || '',
    publishedBookId: row.published_book_id || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const createSubmissionSchema = z.object({
  title: z.string().trim().min(1, 'Vui lòng nhập tên sách.').max(160),
  author: z.string().trim().max(120).optional().default(''),
  category: z.enum(SUBMISSION_CATEGORIES).optional().default('kynang'),
  language: z.enum(['vi', 'en']).optional().default('vi'),
  note: z.string().trim().max(1000).optional().default(''),
  filePathname: z.string().trim().max(320).optional().default(''),
  fileName: z.string().trim().max(200).optional().default(''),
  externalUrl: z.string().trim().max(600).optional().default(''),
});
