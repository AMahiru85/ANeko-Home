import { API_URL } from 'astro:env/client';
import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';
import type { Language } from './locale';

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

const prefix = API_URL.trim();
const base = /^(?:https?:\/\/|\/)/i.test(prefix) ? prefix.replace(/\/+$/, '') : '/api';

export class ApiError extends Error {
  constructor(readonly status: number) { super(`Request failed (${status})`); }
}

async function request<T>(path: string, signal: AbortSignal, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(base + path, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(path.startsWith('/mail/') ? 32000 : 12000)]), method,
    headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    credentials: 'include', cache: 'no-store', body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new ApiError(response.status);
  if (method !== 'GET') return undefined as T;
  return response.json();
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

export const sectionApi = {
  async posts(lang: Language, signal: AbortSignal) {
    const items = await request<PostSummary[]>(`/posts?lang=${lang}`, signal);
    if (!items.every(item => item.slug && item.title && item.category && Number.isFinite(Date.parse(item.date)))) throw new Error('Invalid post list');
    return items;
  },
  async article(slug: string, lang: Language, signal: AbortSignal): Promise<Article> {
    const item = await request<PostSummary & { body?: string; paragraphs?: string[] }>(
      `/posts/${segment(slug)}?lang=${lang}&format=markdown`, signal);
    // The previous Worker only returned paragraphs.
    const body = item.body ?? (Array.isArray(item.paragraphs) ? item.paragraphs.join('\n\n') : undefined);
    if (!item.title || typeof body !== 'string') throw new Error('Invalid article');
    return { ...item, body };
  },
  async gallery(lang: Language, signal: AbortSignal) {
    const items = await request<Photo[]>(`/gallery?lang=${lang}`, signal);
    return items.map(item => ({ ...item, src: webUrl(item.src) }));
  },
  async drive(lang: Language, signal: AbortSignal): Promise<Drive> {
    const data = await request<Drive>(`/drive?lang=${lang}`, signal);
    return { files: data.files.map(driveFile), folders: data.folders.map(folder => ({ ...folder, files: folder.files.map(driveFile) })) };
  },
  async mail(signal: AbortSignal) {
    const items = await request<MailItem[]>('/mail/messages', signal);
    if (!items.every(item => item.id && item.sender && typeof item.address === 'string' && typeof item.body === 'string'
      && typeof item.subject === 'string' && typeof item.draft === 'string' && Number.isFinite(Date.parse(item.date)))) throw new Error('Invalid mail');
    return items;
  },
  async readMail(id: string, signal: AbortSignal) {
    const { body } = await request<{ body: string }>(`/mail/messages/${segment(id)}`, signal);
    if (typeof body !== 'string') throw new Error('Invalid mail body');
    return body;
  },
  mailSettings(signal: AbortSignal) {
    return request<{ canSend: boolean }>('/mail/settings', signal);
  },
  sendMail(message: { to: string; subject: string; text: string }, signal: AbortSignal) {
    return request<void>('/mail/compose', signal, 'POST', message);
  },
  updateMail(id: string, patch: MailPatch, signal: AbortSignal) {
    return request<void>(`/mail/messages/${segment(id)}`, signal, 'PATCH', patch);
  },
  reply(id: string, text: string, signal: AbortSignal) {
    return request<void>(`/mail/messages/${segment(id)}/reply`, signal, 'POST', { text });
  },
};

export function usePageData<T>(load: (signal: AbortSignal) => Promise<T>) {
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
      if (!signal.aborted) error.value = cause instanceof ApiError && [401, 403].includes(cause.status) ? '需要登录或访问权限' : '暂时无法加载';
    }
  }
  onMounted(reload);
  onBeforeUnmount(() => controller?.abort());
  return { data, error, reload };
}
