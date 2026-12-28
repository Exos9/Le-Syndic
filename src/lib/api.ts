export class ApiError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export async function api<T = null>(path: string, options: { method?: "GET" | "POST" | "PATCH"; body?: unknown } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, {
      method: options.method ?? "POST",
      headers: options.body === undefined ? undefined : { "Content-Type": "application/json" },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError("offline");
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError((data as { error?: string } | null)?.error ?? "unexpected");
  return data as T;
}
