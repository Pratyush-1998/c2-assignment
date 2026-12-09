import type { Request, Response } from "express";
import { getAuthenticatedTeam } from "../middleware/authenticate.js";
import {
  getDocumentForTeam,
  listDocumentsForTeam,
  searchDocumentsForTeam,
} from "../services/document.service.js";
import { setAuditDetails } from "../utils/auditLog.js";
import { documentNotFound, HttpError } from "../utils/errors.js";

// Controllers are thin. SECURITY RULE: the team ALWAYS comes from getAuthenticatedTeam(req)
// (set by the API-key middleware). We never read `team` from req.body, req.query or req.params.

const MAX_QUERY_LENGTH = 200;

export async function listDocuments(req: Request, res: Response): Promise<void> {
  const team = getAuthenticatedTeam(req);
  res.status(200).json({ documents: await listDocumentsForTeam(team) });
}

export async function getDocument(req: Request, res: Response): Promise<void> {
  const team = getAuthenticatedTeam(req);
  const documentId = req.params.id;

  if (typeof documentId !== "string") {
    throw documentNotFound();
  }
  setAuditDetails(res, { query: documentId }); // what was asked for (sanitized by the audit log)

  res.status(200).json(await getDocumentForTeam(team, documentId));
}

export async function searchDocuments(req: Request, res: Response): Promise<void> {
  const team = getAuthenticatedTeam(req);

  // We pick out ONLY `query`. Any other field in the body (like a fake "team") is ignored.
  const query: unknown = req.body?.query;

  if (typeof query !== "string" || query.trim() === "" || query.length > MAX_QUERY_LENGTH) {
    throw new HttpError(400, `"query" must be a non-empty string of at most ${MAX_QUERY_LENGTH} characters`);
  }

  const results = await searchDocumentsForTeam(team, query.trim());
  if (results.length === 0) setAuditDetails(res, { outcome: "not_found" });
  res.status(200).json({ results });
}
