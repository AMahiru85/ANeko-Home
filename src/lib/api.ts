import { API_URL } from 'astro:env/client';
import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';
import type { Locale } from '../navigation/paths';

export type PostSummary = { slug: string; title: string; date: string; category: string; minutes: number };
type Article = PostSummary & { body: string };
type Photo = { title: string; src: string; width: number; height: number; collection: string };
export type DriveFile = { name: string; url: string; bytes: number; preview?: string };
type Drive = { folders: { name: string; files: DriveFile[] }[]; files: DriveFile[] };
export type MailItem = {
  id: string; sender: string; address: string; date: string; subject: string; body: string;
  label?: string; folder: 'inbox' | 'archive' | 'trash'; unread: boolean; starred: boolean; draft: string;
  bodyPending?: boolean;
};
export type MailPatch = Partial<Pick<MailItem, 'folder' | 'unread' | 'starred' | 'draft'>>;

const configuredBase = API_URL.trim();
const base = /^(?:https?:\/\/|\/)/i.test(configuredBase) ? configuredBase.replace(/\/+$/, '') : '/api';
const PAGE_TIMEOUT_MS = 12_000;
const MAIL_TIMEOUT_MS = 32_000;
const MAIL_PATH = '/mail/messages';

class ApiError extends Error {
  constructor(readonly status: number) { super(`Request failed (${status})`); }
}

export function errorLabel(cause: unknown, fallback: string, messages?: Readonly<Partial<Record<number, string>>>) {
  if (!(cause instanceof ApiError)) return fallback;
  const { status } = cause;
  if (status === 401 || status === 403) return '需要登录或访问权限';
  return messages?.[status] ?? fallback;
}

type WriteMethod = 'POST' | 'PATCH';
function request<T>(path: string, signal: AbortSignal): Promise<T>;
function request(path: string, signal: AbortSignal, method: WriteMethod, body: unknown): Promise<void>;
async function request<T>(path: string, signal: AbortSignal, method: 'GET' | WriteMethod = 'GET', body?: unknown): Promise<T | void> {
  const response = await fetch(base + path, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(path.startsWith('/mail/') ? MAIL_TIMEOUT_MS : PAGE_TIMEOUT_MS)]), method,
    headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    credentials: 'include', cache: 'no-store', body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new ApiError(response.status);
  return method === 'GET' ? response.json() : undefined;
}

function segment(value: string) {
  if (!value || value === '.' || value === '..') throw new Error('Invalid identifier');
  return encodeURIComponent(value);
}

// Only regular web URLs may become links or image sources in the public pages.
function webUrl(value: string) {
  const url = new URL(value, location.origin);
  if (!value || !['http:', 'https:'].includes(url.protocol)) throw new Error('Invalid media URL');
  return url.href;
}

function driveFile(file: DriveFile) {
  return { ...file, url: webUrl(file.url), preview: file.preview && webUrl(file.preview) };
}

export const api = {
  async posts(lang: Locale, signal: AbortSignal) {
    const items = await request<PostSummary[]>(`/posts?lang=${lang}`, signal);
    if (!items.every(item => item.slug && item.title && item.category && Number.isFinite(Date.parse(item.date)))) throw new Error('Invalid post list');
    return items;
  },
  async article(slug: string, lang: Locale, signal: AbortSignal): Promise<Article> {
    const item = await request<PostSummary & { body?: string; paragraphs?: string[] }>(
      `/posts/${segment(slug)}?lang=${lang}&format=markdown`, signal);
    // The previous Worker only returned paragraphs.
    const body = item.body ?? (Array.isArray(item.paragraphs) ? item.paragraphs.join('\n\n') : undefined);
    if (!item.title || typeof body !== 'string') throw new Error('Invalid article');
    return { ...item, body };
  },
  async gallery(lang: Locale, signal: AbortSignal) {
    const items = await request<Photo[]>(`/gallery?lang=${lang}`, signal);
    return items.map(item => ({ ...item, src: webUrl(item.src) }));
  },
  async drive(lang: Locale, signal: AbortSignal): Promise<Drive> {
    const data = await request<Drive>(`/drive?lang=${lang}`, signal);
    return { files: data.files.map(driveFile), folders: data.folders.map(folder => ({ ...folder, files: folder.files.map(driveFile) })) };
  },
  async mail(signal: AbortSignal) {
    const items = await request<MailItem[]>(MAIL_PATH, signal);
    if (!items.every(item => item.id && item.sender && typeof item.address === 'string' && typeof item.body === 'string'
      && typeof item.subject === 'string' && typeof item.draft === 'string' && Number.isFinite(Date.parse(item.date)))) throw new Error('Invalid mail');
    return items;
  },
  async readMail(id: string, signal: AbortSignal) {
    const { body } = await request<{ body: string }>(`${MAIL_PATH}/${segment(id)}`, signal);
    if (typeof body !== 'string') throw new Error('Invalid mail body');
    return body;
  },
  mailSettings(signal: AbortSignal) {
    return request<{ canSend: boolean }>('/mail/settings', signal);
  },
  sendMail(message: { to: string; subject: string; text: string }, signal: AbortSignal) {
    return request('/mail/compose', signal, 'POST', message);
  },
  updateMail(id: string, patch: MailPatch, signal: AbortSignal) {
    return request(`${MAIL_PATH}/${segment(id)}`, signal, 'PATCH', patch);
  },
  reply(id: string, text: string, signal: AbortSignal) {
    return request(`${MAIL_PATH}/${segment(id)}/reply`, signal, 'POST', { text });
  },
};

export function useResource<T>(load: (signal: AbortSignal) => Promise<T>) {
  const data = ref(null) as Ref<T | null>;
  const error = ref('');
  let controller: AbortController | undefined;
  async function reload() {
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    error.value = '';
    try {
      const result = await load(signal);
      if (!signal.aborted) data.value = result;
    } catch (cause) {
      if (!signal.aborted) error.value = errorLabel(cause, '暂时无法加载');
    }
  }
  onMounted(reload);
  onBeforeUnmount(() => controller?.abort());
  return { data, error, reload };
}
