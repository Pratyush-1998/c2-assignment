import type { Request, Response } from "express";
import { getKnowledgeAgent } from "../agents/index.js";
import { getAuthenticatedTeam } from "../middleware/authenticate.js";
import { setAuditDetails } from "../utils/auditLog.js";
import { HttpError } from "../utils/errors.js";

// SECURITY RULE (same as the other controllers): the team ALWAYS comes from getAuthenticatedTeam(req)
// (the API key). A `team` field in the body or query is never read.

const MAX_QUESTION_LENGTH = 500;

// Validates the request body and returns the trimmed question (shared with POST /ask).
// Picks out ONLY `question`. Anything else in the body (like a fake "team") is ignored.
export function parseQuestion(body: unknown): string {
  const question: unknown = typeof body === "object" && body !== null ? (body as { question?: unknown }).question : undefined;

  if (typeof question !== "string" || question.trim() === "" || question.length > MAX_QUESTION_LENGTH) {
    throw new HttpError(400, `"question" must be a non-empty string of at most ${MAX_QUESTION_LENGTH} characters`);
  }
  return question.trim();
}

// POST /api/agent/ask   { "question": "..." }
export async function askAgent(req: Request, res: Response): Promise<void> {
  const team = getAuthenticatedTeam(req);
  const question = parseQuestion(req.body);

  const result = await getKnowledgeAgent().ask({ team, question });
  if (result.outcome === "unknown") setAuditDetails(res, { outcome: "not_found" }); // HTTP 200, but nothing was found
  res.status(200).json(result);
}
