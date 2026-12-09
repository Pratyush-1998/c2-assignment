import type { Request, RequestHandler, Response } from "express";
import { rateLimit } from "express-rate-limit";
import { env } from "../config/env.js";
import { getAuthenticatedTeam } from "./authenticate.js";

// RATE LIMITING for POST /ask. Two limiters, for two different dangers:
//
//  1. authFailureLimiter (runs BEFORE authenticate, counted per IP address)
//     Stops people from guessing API keys. It counts ONLY requests that were answered with 401,
//     so valid traffic never uses it up.
//
//  2. questionLimiter (runs AFTER authenticate, counted per TEAM)
//     Every question makes several slow calls to the language model, so one team must not be
//     able to flood the server. The counter is keyed by the team that the API key proved,
//     never by anything the caller sends in the body.
//
// Counters live in this process's memory. That is fine for one server; with several servers
// you would use a shared store (for example Redis). Never log keys here: we only count.

export interface AskRateLimits {
  questionsPerMinute: number; // per team
  authFailuresPer15Minutes: number; // per IP address
}

export const defaultAskRateLimits: AskRateLimits = {
  questionsPerMinute: env.askRateLimitPerMinute,
  authFailuresPer15Minutes: env.authFailureLimit,
};

// The same 429 body for both limiters, in the same shape as every other /ask error.
// (The library also sends a Retry-After header and the standard RateLimit headers.)
function tooManyRequests(_req: Request, res: Response): void {
  res.status(429).json({ success: false, error: "Too many requests. Please try again later." });
}

export function createRateLimiters(limits: AskRateLimits): { authFailureLimiter: RequestHandler; questionLimiter: RequestHandler } {
  const authFailureLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: limits.authFailuresPer15Minutes,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skipSuccessfulRequests: true, // "successful" is defined on the next line: anything except 401
    requestWasSuccessful: (_req, res) => res.statusCode !== 401,
    handler: tooManyRequests,
  });

  const questionLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: limits.questionsPerMinute,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    keyGenerator: (req) => getAuthenticatedTeam(req), // the team proven by the API key
    handler: tooManyRequests,
  });

  return { authFailureLimiter, questionLimiter };
}
