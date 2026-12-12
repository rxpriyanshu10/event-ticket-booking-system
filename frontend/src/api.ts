export type User = { id: number; email: string; role: "USER" | "ADMIN" };
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  method = "GET",
  data?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const token = sessionStorage.getItem("eventline");
  const headers = new Headers();
  if (token) headers.set("Authorization", "Bearer " + token);
  if (data !== undefined) headers.set("Content-Type", "application/json");
  const response = await fetch("/api" + path, {
    method,
    headers,
    signal,
    body: JSON.stringify(data),
  }).catch((error) => {
    if (signal?.aborted) throw error;
    throw new Error(
      method === "GET"
        ? "Connection failed. Please retry."
        : "Connection lost. Check the result before trying again.",
    );
  });
  if (response.status === 204) return undefined as T;
  if (
    response.status === 401 &&
    token &&
    token === sessionStorage.getItem("eventline")
  )
    window.dispatchEvent(new Event("expired"));
  const body = await response.json().catch(() => {
    throw new Error("Unexpected server response");
  });
  if (!response.ok)
    throw new ApiError(body.error || "Request failed", response.status);
  return body;
}
