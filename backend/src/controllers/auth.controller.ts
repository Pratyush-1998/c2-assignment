import type { Request, Response } from "express";
import { isTeam } from "../config/teams.js";
import { getAuthenticatedSessionToken, getAuthenticatedTeam } from "../middleware/authenticate.js";
import { profileForTeam } from "../services/authProfile.service.js";
import { verifyLogin } from "../services/login.service.js";
import { createSession, revokeSession } from "../services/session.service.js";
import { HttpError } from "../utils/errors.js";

// POST /api/auth/login  { "role": "hr_key", "passcode": "..." }
// Team is decided only after passcode verification — never trust role alone.
export function login(req: Request, res: Response): void {
  const role = req.body?.role;
  const passcode = req.body?.passcode;
  const team = verifyLogin(role, passcode);

  if (!team) {
    throw new HttpError(401, "Invalid role or passcode");
  }

  const token = createSession(team);
  const user = profileForTeam(team);
  res.status(200).json({ token, user });
}

export function me(req: Request, res: Response): void {
  const team = getAuthenticatedTeam(req);
  res.status(200).json({ user: profileForTeam(team) });
}

export function logout(req: Request, res: Response): void {
  const token = getAuthenticatedSessionToken(req);
  if (token) revokeSession(token);
  res.status(200).json({ success: true });
}

export function parseLoginBody(body: unknown): void {
  if (typeof body !== "object" || body === null) {
    throw new HttpError(400, "Invalid JSON body");
  }
  if (!isTeam((body as { role?: unknown }).role)) {
    throw new HttpError(400, "role must be hr_key, finance_key or general_key");
  }
  if (typeof (body as { passcode?: unknown }).passcode !== "string" || !(body as { passcode: string }).passcode.trim()) {
    throw new HttpError(400, "passcode is required");
  }
}