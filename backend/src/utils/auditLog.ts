import type { Response } from "express";
import { env } from "../config/env.js";

// AUDIT LOG: one structured line for every API call and every MCP tool call, so that afterwards
// someone can answer "who asked what, and what happened?".
//
// Each entry has:
//   timestamp  when it happened (ISO 8601, UTC)
//   team       the team proven by the API key, or "anonymous" if the key was missing or wrong
//   action     the endpoint ("POST /ask") or the MCP tool name ("search_knowledge")
//   query      what was asked, SANITIZED (see sanitizeForLog). Left out when there is none
//   outcome    "success" | "denied" | "not_found" | "error"
//   channel    "api" or "mcp"
//   detail     optional fixed text such as "HTTP 401" (never user data)
//
// WHAT IS NEVER LOGGED: API keys, request headers, answers, document text, document chunks.
// There is simply no field that could hold them: callers pass the question text only.
//
// WHY "denied" IS NOT USED FOR "the document exists but is restricted": the system is built so that
// a restricted document looks exactly like a missing one, and restricted text is never even read
// for the wrong team. So both are "not_found" here too. "denied" means a security control refused
// the request: a missing or wrong API key, or a rate limit.

export type AuditOutcome = "success" | "denied" | "not_found" | "error";

export interface AuditEntry {
  timestamp: string;
  team: string;
  action: string;
  query?: string;
  outcome: AuditOutcome;
  channel: "api" | "mcp";
  detail?: string;
}

export type AuditSink = (entry: AuditEntry) => void;

export const MAX_LOGGED_QUERY_LENGTH = 100;

// ---- Sanitizing -------------------------------------------------------------------------------

const REDACTED_KEY = "[REDACTED_KEY]";

// Order matters: specific patterns first, then the generic "looks like a secret" rule.
const PATTERNS: Array<[RegExp, string]> = [
  // "api key: abc", "x-api-key=abc", "authorization: Bearer abc", "password is abc", "token=abc"
  [/\b(?:x-api-key|api[-_ ]?key|authorization|password|passwd|secret|token)\b\s*(?:[:=]|\bis\b)\s*(?:bearer\s+)?\S+/gi, REDACTED_KEY],
  [/\bbearer\s+\S+/gi, REDACTED_KEY],
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[REDACTED_EMAIL]"],
  // 9 or more digits, possibly separated by spaces or dashes: phone, card, national id, account numbers
  [/\b\d(?:[ -]?\d){8,}\b/g, "[REDACTED_NUMBER]"],
  // Any long run of key-like characters that contains a digit (our demo keys, real keys, tokens).
  // "/" is not part of it, so URL paths such as "/api/documents/hr-001" are not mistaken for a key.
  [/\b(?=[A-Za-z_-]*\d)[A-Za-z0-9_-]{20,}\b/g, REDACTED_KEY],
];

function configuredSecrets(): string[] {
  return [...Object.values(env.apiKeys), env.mcpApiKey].filter((secret) => secret.length >= 8);
}

// Makes free text safe to put in a log line:
//   1. removes the exact API keys this server knows (and anything that looks like a key, email or long number)
//   2. replaces control characters (newlines, tabs) with spaces, so one value can never fake a second log line
//   3. collapses spaces and cuts the text to MAX_LOGGED_QUERY_LENGTH characters
// Redaction happens BEFORE cutting, so a cut can never leave half a secret behind.
export function sanitizeForLog(value: unknown, maxLength = MAX_LOGGED_QUERY_LENGTH): string | undefined {
  if (typeof value !== "string") return undefined;

  let text = value;
  for (const secret of configuredSecrets()) text = text.split(secret).join(REDACTED_KEY);
  for (const [pattern, replacement] of PATTERNS) text = text.replace(pattern, replacement);

  // eslint-disable-next-line no-control-regex
  // (also invisible and right-to-left override characters, which can make a log line display differently from what it says)
  text = text.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]+/g, " ").replace(/\s+/g, " ").trim();
  if (text === "") return undefined;

  return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text;
}

// ---- Writing ----------------------------------------------------------------------------------

// Default sink: one line on standard output, "[audit] {json}". (In the MCP server console.log is
// already redirected to stderr, so the protocol channel stays clean.) Quiet while running tests.
function consoleSink(entry: AuditEntry): void {
  if (env.nodeEnv === "test") return;
  console.log(`[audit] ${JSON.stringify(entry)}`);
}

let sink: AuditSink = consoleSink;

// For tests, or to send the audit trail somewhere else (a file, a log service). Returns a function
// that restores the previous sink.
export function setAuditSink(next: AuditSink): () => void {
  const previous = sink;
  sink = next;
  return () => {
    sink = previous;
  };
}

export interface AuditInput {
  team: string;
  action: string;
  query?: unknown; // raw text: sanitized here, so callers cannot forget to
  outcome: AuditOutcome;
  channel: "api" | "mcp";
  detail?: string;
}

// Never throws: failing to write a log line must not break (or reveal anything in) a request.
export function recordAudit(input: AuditInput): void {
  try {
    const query = sanitizeForLog(input.query);
    sink({
      timestamp: new Date().toISOString(),
      team: input.team,
      action: sanitizeForLog(input.action, 80) ?? "unknown",
      ...(query === undefined ? {} : { query }),
      outcome: input.outcome,
      channel: input.channel,
      ...(input.detail ? { detail: input.detail } : {}),
    });
  } catch {
    console.error("[error] Audit log write failed");
  }
}

// ---- Letting controllers add details ------------------------------------------------------------
// The audit middleware (middleware/auditLogger.ts) logs every request. A controller can add what
// only it knows: the query when it is not in the body (a document id), or a more precise outcome
// (a 200 response that contains "I don't know").

export interface AuditDetails {
  query?: string;
  outcome?: AuditOutcome;
}

export function setAuditDetails(res: Response, details: AuditDetails): void {
  res.locals.audit = { ...(res.locals.audit as AuditDetails | undefined), ...details };
}

export function getAuditDetails(res: Response): AuditDetails {
  return (res.locals.audit as AuditDetails | undefined) ?? {};
}
