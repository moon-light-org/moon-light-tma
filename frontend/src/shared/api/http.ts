const API_BASE_URL = (import.meta.env?.VITE_BACKEND_URL || "http://localhost:3000").replace(/\/+$/, "");

export class HttpError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly nextEligibleAt?: string;

  constructor(message: string, status: number, code?: string, nextEligibleAt?: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
    this.nextEligibleAt = nextEligibleAt;
  }
}

type FetchOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  telegramInitData?: string | null;
  timeoutMs?: number;
  bearer?: string;
  baseUrl?: string;
};

export async function httpJson<T>(path: string, options: FetchOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (options.bearer) headers.Authorization = `Bearer ${options.bearer}`;
  if (options.telegramInitData) {
    headers["X-Telegram-Init-Data"] = options.telegramInitData;
  }

  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), options.timeoutMs ?? 12000);
  let response: Response;
  try {
    response = await fetch(`${options.baseUrl ?? API_BASE_URL}${normalizedPath}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new HttpError("The server is taking too long to respond. Please try again.", 408);
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }

  if (!response.ok) {
    let message = `Request failed: ${response.status}`;
    let detail: { error?: string; code?: string; nextEligibleAt?: string } = {};
    try {
      detail = await response.json();
      if (detail?.error) {
        message = detail.error;
      }
    } catch {
      // no-op
    }
    throw new HttpError(message, response.status, detail?.code, detail?.nextEligibleAt);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
