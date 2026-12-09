import type { NextFunction, Request, Response } from "express";
import { describeError, HttpError } from "../utils/errors.js";
import { logger } from "../utils/logger.js";

// Runs when a route has no match (404).
export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
}

// Errors thrown by Express's JSON parser (bad JSON, body too large) have a `type` like "entity.parse.failed".
function isBodyParserError(err: unknown): err is { type: string; status: number } {
  return (
    typeof err === "object" &&
    err !== null &&
    "type" in err &&
    typeof err.type === "string" &&
    err.type.startsWith("entity.") &&
    "status" in err &&
    typeof err.status === "number"
  );
}

// Errors from the file-upload library (file too large, too many files...). Matched by name
// so this file does not need to import the library.
function isUploadError(err: unknown): err is { name: string; code: string } {
  return (
    typeof err === "object" &&
    err !== null &&
    "name" in err &&
    err.name === "MulterError" &&
    "code" in err &&
    typeof err.code === "string"
  );
}

// Decides the HTTP status and the safe message for any error. Shared by both error handlers below.
// We never send stack traces or internal details to the client (security).
function resolveError(err: unknown): { status: number; message: string } {
  // Expected errors, e.g. "Document not found" (404). Safe to show the message.
  if (err instanceof HttpError) {
    return { status: err.status, message: err.message };
  }

  // Bad request bodies. We deliberately do NOT log `err`: a JSON parse error can contain
  // a piece of the request body, and bodies must never end up in logs.
  if (isBodyParserError(err)) {
    return { status: err.status, message: "Invalid request body" };
  }

  if (isUploadError(err)) {
    const tooLarge = err.code === "LIMIT_FILE_SIZE";
    return { status: tooLarge ? 413 : 400, message: tooLarge ? "File is too large" : "Invalid upload" };
  }

  // Unexpected error: log a short description only (name + message, no stack, no error properties
  // that might hold request data or document text).
  logger.error(`Unhandled error (${describeError(err)})`);
  return { status: 500, message: "Internal server error" };
}

// Runs when any route throws an error. Express recognises it by the 4 arguments.
// Response shape: { "error": "..." }
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const { status, message } = resolveError(err);
  res.status(status).json({ error: message });
}

// The same, for POST /ask, whose responses always carry a `success` flag:
// { "success": false, "error": "..." }
export function askErrorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const { status, message } = resolveError(err);
  res.status(status).json({ success: false, error: message });
}
