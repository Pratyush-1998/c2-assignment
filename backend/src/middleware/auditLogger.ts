import type { NextFunction, Request, Response } from "express";
import { getAuditDetails, recordAudit, type AuditOutcome } from "../utils/auditLog.js";
import { getSafePath } from "../utils/safePath.js";

// AUDIT MIDDLEWARE: writes one audit entry for every request that passes through it, after the
// response has been sent (so the real status code is known).
//
// Mount it FIRST on a router, before rate limiting and authentication, so that refused requests
// (wrong key, too many requests) are recorded too:
//     router.use("/documents", auditRequests, authenticate, documentRouter);
//
// SECURITY: it reads the team from `req.auth` (set by the API-key check), never from the request.
// The only request data it uses is the question text (`question` or `query` in the body), and only
// for authenticated callers; it is sanitized before it is written. Headers (where the API key
// lives) and response bodies (which may contain document text) are never touched.

// Which HTTP status means which outcome. Anything not listed (400 invalid input, 413, 5xx) is "error".
export function outcomeFromStatus(status: number): AuditOutcome {
  if (status < 400) return "success";
  if (status === 404) return "not_found";
  if (status === 401 || status === 403 || status === 429) return "denied";
  return "error";
}

export function auditRequests(req: Request, res: Response, next: NextFunction): void {
  // Captured NOW, while we are still inside the router that was mounted at this path.
  // (Express resets req.baseUrl once the request leaves the router, i.e. before "finish".)
  const mountPath = req.baseUrl;
  const subPath = req.path;

  res.on("finish", () => {
    const team = req.auth?.team;
    const details = getAuditDetails(res);

    // Endpoint name: the route pattern when a route matched ("POST /api/documents/:id"),
    // otherwise the mount path plus the requested sub-path (a refused request never reached a route).
    const routePath = typeof req.route?.path === "string" ? req.route.path : undefined;
    const endpoint = routePath !== undefined ? joinPaths(mountPath, routePath) : joinPaths(mountPath, subPath);

    recordAudit({
      team: team ?? "anonymous",
      action: `${req.method} ${endpoint || getSafePath(req)}`,
      // No query for anonymous callers: the text is attacker-controlled and the request was refused.
      query: team ? (details.query ?? questionFrom(req.body)) : undefined,
      outcome: details.outcome ?? outcomeFromStatus(res.statusCode),
      channel: "api",
      detail: `HTTP ${res.statusCode}`,
    });
  });

  next();
}

function joinPaths(base: string, rest: string): string {
  const joined = `${base}${rest}`.replace(/\/{2,}/g, "/");
  return joined.length > 1 ? joined.replace(/\/$/, "") : joined;
}

// The text the caller asked about, if the body has one.
function questionFrom(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const { question, query } = body as { question?: unknown; query?: unknown };
  if (typeof question === "string") return question;
  if (typeof query === "string") return query;
  return undefined;
}
