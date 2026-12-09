// An error that carries an HTTP status code. Services and controllers `throw` it,
// and the error handler middleware turns it into a JSON response.

export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

// A short, safe description of an unexpected error for logs: name + message only (no stack,
// no error properties that might hold request data), cut to 200 characters.
export function describeError(error: unknown): string {
  if (error instanceof Error) {
    return `${error.name}: ${error.message}`.slice(0, 200);
  }
  return "Unknown error";
}

// SECURITY: this ONE function is used for BOTH "document does not exist" and
// "document exists but your team may not read it". Because the status and message
// are identical, an attacker cannot use the response to discover which restricted
// documents exist. Never add the document id or a reason to this message.
export function documentNotFound(): HttpError {
  return new HttpError(404, "Document not found");
}
