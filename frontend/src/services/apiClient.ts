import { env } from "../config/env";
import { authHeaders } from "./authStorage";

export async function apiGet<T>(path: string): Promise<T> {
  const response = await fetch(`${env.apiBaseUrl}${path}`, {
    headers: { ...authHeaders() },
  });

  if (!response.ok) {
    throw new Error(`Request failed with status ${response.status}`);
  }

  return (await response.json()) as T;
}

interface ApiPostOptions {
  headers?: Record<string, string>;
  /** For long-running endpoints such as POST /ask (CPU Ollama). Default 300000 ms. */
  timeoutMs?: number;
  /** Login and other unauthenticated calls */
  skipAuth?: boolean;
}

export async function apiPost<T>(
  path: string,
  body: unknown,
  options: ApiPostOptions = {},
): Promise<{ status: number; data: T }> {
  const timeoutMs = options.timeoutMs ?? 300_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${env.apiBaseUrl}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(options.skipAuth ? {} : authHeaders()),
        ...options.headers,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const data = (await response.json()) as T;
    return { status: response.status, data };
  } finally {
    clearTimeout(timer);
  }
}