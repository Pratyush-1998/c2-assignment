// The only place in the frontend that reads environment variables.

export const env = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL ?? "http://localhost:4000",
  askTimeoutMs: Number(import.meta.env.VITE_ASK_TIMEOUT_MS ?? 300_000),
};