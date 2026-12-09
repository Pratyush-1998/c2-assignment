import type { Request, Response } from "express";
import { NO_ANSWER_TEXT } from "../agents/agentConfig.js";
import { getKnowledgeAgent } from "../agents/index.js";
import { getAuthenticatedTeam } from "../middleware/authenticate.js";
import { parseQuestion } from "./agent.controller.js";

// POST /ask   { "question": "..." }
//
// SECURITY RULE (same as the other controllers): the team ALWAYS comes from getAuthenticatedTeam(req)
// (the API key). A `team` field in the body or query is never read: parseQuestion() picks out
// the question and nothing else.
//
// Responses (the agent does the work; see src/agents/):
//   200 { success: true,  answer, citations: [{ documentName, section, version }] }
//   404 { success: false, error: "Not found", answer: "I don't know...", citations: [] }
//   4xx/5xx { success: false, error }   (validation, authentication, rate limit, outages)

// The 404 for "no relevant authorized content". It is the SAME for every reason (nothing matched,
// the content exists but belongs to another team, the question is off topic), so it never reveals
// whether restricted content exists.
const NOT_FOUND_BODY = { success: false, error: "Not found", answer: NO_ANSWER_TEXT, citations: [] };

export async function ask(req: Request, res: Response): Promise<void> {
  const team = getAuthenticatedTeam(req);
  const question = parseQuestion(req.body);

  const result = await getKnowledgeAgent().ask({ team, question });

  if (result.outcome === "unknown") {
    res.status(404).json(NOT_FOUND_BODY);
    return;
  }

  // "answered" (cited answer) or "small_talk" (greeting, no citations).
  // The [1], [2] markers inside `answer` match the order of `citations`: [1] is citations[0].
  res.status(200).json({
    success: true,
    answer: result.content,
    citations: result.citations.map(({ documentName, section, version }) => ({ documentName, section, version })),
  });
}
