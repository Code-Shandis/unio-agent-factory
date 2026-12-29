import { useStore } from "./store";

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

export async function api<T = any>(path: string, method = "GET", body?: unknown): Promise<T> {
  const token = useStore.getState().token;
  const response = await fetch(`/api/v1${path}`, {
    method,
    headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body !== undefined && { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 401 && token) useStore.getState().signOut();
  const value = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(value?.title ?? `Request failed (${response.status}).`, response.status);
  return value as T;
}

export async function download(path: string, name: string) {
  const response = await fetch(`/api/v1${path}`, { headers: { authorization: `Bearer ${useStore.getState().token}` } });
  if (!response.ok) throw new ApiError((await response.json().catch(() => null))?.title ?? "Download failed.", response.status);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(await response.blob());
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}
