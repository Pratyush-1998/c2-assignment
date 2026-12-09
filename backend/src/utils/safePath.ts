import type { Request } from "express";

// The URL path WITHOUT the query string, for logging.
// Query strings can contain sensitive values (tokens, search text), so we never log them.
// We use originalUrl because Express changes req.path while a request moves through routers.
export function getSafePath(req: Request): string {
  return req.originalUrl.split("?")[0] ?? "";
}
