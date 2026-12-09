const STORAGE_KEY = "ska_session_token";

export function getSessionToken(): string | null {
  return sessionStorage.getItem(STORAGE_KEY);
}

export function setSessionToken(token: string): void {
  sessionStorage.setItem(STORAGE_KEY, token);
}

export function clearSessionToken(): void {
  sessionStorage.removeItem(STORAGE_KEY);
}

export function authHeaders(): Record<string, string> {
  const token = getSessionToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}