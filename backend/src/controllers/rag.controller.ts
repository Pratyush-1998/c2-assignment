import type { Request, Response } from "express";
import { documentOwnerForAuthTeam } from "../config/teams.js";
import { getAuthenticatedTeam } from "../middleware/authenticate.js";
import { getRagServices } from "../services/rag/index.js";
import { DEFAULT_TOP_K } from "../services/rag/retrieval.service.js";
import { setAuditDetails } from "../utils/auditLog.js";
import { HttpError } from "../utils/errors.js";

// Controllers stay thin. SECURITY RULE (same as the documents controller): the team ALWAYS comes
// from getAuthenticatedTeam(req) (the API key). A `team` field in the body or query is never read.

const MAX_QUERY_LENGTH = 500;
const MAX_TOP_K = 10;

// POST /api/rag/documents   (multipart/form-data)
//   file           the PDF or TXT file (required)
//   documentName   optional, defaults to the file name
//   version        optional, e.g. "2.1", defaults to "1.0"
//   visibility     optional: "team" (default) or "public"
export async function uploadDocument(req: Request, res: Response): Promise<void> {
  const uploaderTeam = getAuthenticatedTeam(req);

  if (!req.file) {
    throw new HttpError(400, 'A file is required (form field name: "file").');
  }

  const body: Record<string, unknown> = req.body ?? {};
  const visibility = body.visibility ?? "team";

  if (visibility !== "team" && visibility !== "public") {
    throw new HttpError(400, 'visibility must be "team" or "public".');
  }

  const documentOwner = documentOwnerForAuthTeam(uploaderTeam);
  if (visibility === "team" && documentOwner === null) {
    throw new HttpError(403, "This role can only upload public documents.");
  }

  // The document is owned by the uploader's mapped document team (from the API key), or by "public".
  const result = await getRagServices().ingestion.ingest({
    file: req.file.buffer,
    fileName: req.file.originalname,
    team: visibility === "public" ? "public" : documentOwner!,
    visibility,
    documentName: optionalString(body.documentName, "documentName"),
    version: optionalString(body.version, "version"),
  });

  res.status(201).json(result);
}

// POST /api/rag/search   { "query": "...", "topK": 5 }
export async function searchKnowledge(req: Request, res: Response): Promise<void> {
  const team = getAuthenticatedTeam(req);

  // Pick out ONLY `query` and `topK`. Anything else in the body (like a fake "team") is ignored.
  const query: unknown = req.body?.query;
  const topK: unknown = req.body?.topK ?? DEFAULT_TOP_K;

  if (typeof query !== "string" || query.trim() === "" || query.length > MAX_QUERY_LENGTH) {
    throw new HttpError(400, `"query" must be a non-empty string of at most ${MAX_QUERY_LENGTH} characters`);
  }
  if (typeof topK !== "number" || !Number.isInteger(topK) || topK < 1 || topK > MAX_TOP_K) {
    throw new HttpError(400, `"topK" must be a whole number between 1 and ${MAX_TOP_K}`);
  }

  const results = await getRagServices().retrieval.retrieve({ team, query: query.trim(), topK });
  if (results.length === 0) setAuditDetails(res, { outcome: "not_found" });
  res.status(200).json({ results });
}

function optionalString(value: unknown, field: string): string | undefined {
  if (value === undefined || value === "") return undefined;
  if (typeof value !== "string") {
    throw new HttpError(400, `${field} must be text.`);
  }
  return value;
}
