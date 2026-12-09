// Used only by dashboard/profile/documents mock services (see README §16).
// Chat uses the real backend via chatService.ts -> POST /ask.

export function mockRequest<T>(data: T, delayMs = 500): Promise<T> {
  return new Promise((resolve) => {
    setTimeout(() => resolve(structuredClone(data)), delayMs);
  });
}
