import type { Activity } from "./activity";
import type { Item } from "./item";

/** `code` is one of the server's short error words, or "offline". */
export class ApiError extends Error {
  constructor(readonly code: string, readonly status: number, message = code) { super(message); }
}

export async function call<T = void>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      ...(body instanceof FormData ? { body } : body !== undefined && { body: JSON.stringify(body), headers: { "content-type": "application/json" } }),
    });
  } catch {
    throw new ApiError("offline", 0);
  }
  const text = await res.text();
  const json: unknown = text.startsWith("{") ? JSON.parse(text) : null;
  if (!res.ok) {
    const e = json as { error?: string; code?: string; message?: string } | null;
    throw new ApiError(e?.error ?? e?.code ?? "server", res.status, e?.message);
  }
  return json as T;
}

export interface SiteConfig { google: boolean; email: boolean; signups: boolean; pushKey: string | null; operator: string; contactEmail: string; sortsPerMonth: number }
export interface Me { id: string; email: string; sorts: number; sortsPerMonth: number; bytes: number; storageBytes: number }

export const assetUrl = (id: string) => `/api/files/${id}`;

export interface LiveEvents {
  /** Connected, or connected again: fetch everything, something may have been missed. */
  hello: () => void;
  items: (e: { items: Item[]; gone: string[] }) => void;
  sorted: (e: { activity: Activity; items: Item[] }) => void;
  trouble: (e: { ids: string[]; reason: string }) => void;
  /** Refused for good, usually because the session ended. */
  closed: () => void;
}
export function listen(on: LiveEvents): () => void {
  const source = new EventSource("/api/events");
  for (const name of ["hello", "items", "sorted", "trouble"] as const)
    source.addEventListener(name, (e) => on[name](JSON.parse((e as MessageEvent<string>).data)));
  source.onerror = () => { if (source.readyState === EventSource.CLOSED) on.closed(); }; // otherwise it is reconnecting
  return () => source.close();
}
