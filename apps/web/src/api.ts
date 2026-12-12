import type { Session } from '@fieldmate/shared';

const SESSION_KEY = 'fieldmate.session';
const UNREACHABLE = 'Could not reach FieldMate. Try again.';

export function getSession(): Session | null {
  return JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null');
}

export async function login(email: string, password: string) {
  const session = await request<Session>('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}

/** Reloading the page also drops every cached response of the old session. */
export function logout() {
  localStorage.removeItem(SESSION_KEY);
  window.location.assign('/');
}

/** GET an API path as the signed-in agent. Empty query values are left out. */
export function get<T>(path: string, query: Record<string, string | number | undefined> = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value) params.set(key, String(value));
  return request<T>(`${path}?${params}`, {
    headers: { Authorization: `Bearer ${getSession()?.token}` },
  });
}

export async function post<T>(path: string, body: unknown): Promise<T> {
  return (await send(path, postAs(body))).json();
}

/** POST that answers with a stream of text, such as the chat. */
export async function postForStream(path: string, body: unknown, signal: AbortSignal) {
  const res = await send(path, { ...postAs(body), signal });
  return res.body!.pipeThrough(new TextDecoderStream());
}

/** Uploads a photo and returns its id. */
export async function uploadPhoto(photo: Blob) {
  const body = new FormData();
  body.set('file', photo, 'photo.jpg');
  const headers = { Authorization: `Bearer ${getSession()?.token}` };
  const res = await send('/uploads', { method: 'POST', headers, body });
  return ((await res.json()) as { id: number }).id;
}

const postAs = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${getSession()?.token}`,
  },
  body: JSON.stringify(body),
});

async function request<T>(path: string, init: RequestInit): Promise<T> {
  return (await send(path, init)).json();
}

async function send(path: string, init: RequestInit) {
  const res = await fetch(`/api${path}`, init).catch(() => null);
  if (!res) throw new Error(UNREACHABLE);
  if (res.status === 401 && getSession()) logout();
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error ?? UNREACHABLE);
  }
  return res;
}
