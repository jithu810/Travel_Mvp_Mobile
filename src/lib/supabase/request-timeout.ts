// Per-request timeout for the shared Supabase fetch.
// Ordinary reads/writes keep the 15 s limit. Storage object uploads send whole
// photos and can take much longer on slow mobile data, so they get 120 s.
export const DEFAULT_TIMEOUT_MS = 15_000;
export const UPLOAD_TIMEOUT_MS = 120_000;

function requestUrl(input: unknown): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  if (input && typeof (input as { url?: unknown }).url === 'string') return (input as { url: string }).url;
  return '';
}

function requestMethod(input: unknown, init?: { method?: string }): string {
  const method = init?.method ?? (input && typeof (input as { method?: unknown }).method === 'string' ? (input as { method: string }).method : 'GET');
  return method.toUpperCase();
}

export function isStorageUpload(input: unknown, init?: { method?: string }): boolean {
  const method = requestMethod(input, init);
  if (method !== 'POST' && method !== 'PUT') return false;
  try { return new URL(requestUrl(input)).pathname.includes('/storage/v1/object/'); }
  catch { return false; }
}

export function requestTimeoutMs(input: unknown, init?: { method?: string }): number {
  return isStorageUpload(input, init) ? UPLOAD_TIMEOUT_MS : DEFAULT_TIMEOUT_MS;
}
