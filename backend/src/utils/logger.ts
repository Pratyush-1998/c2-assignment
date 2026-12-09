// A tiny logger so we can swap it for a real one (pino, winston) later
// without touching the rest of the code.

export const logger = {
  info: (message: string) => console.log(`[info] ${message}`),
  warn: (message: string) => console.warn(`[warn] ${message}`),
  error: (message: string, error?: unknown) =>
    console.error(`[error] ${message}`, error ?? ""),
};
