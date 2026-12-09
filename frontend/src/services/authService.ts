import type { AuthUser } from "../types/auth";
import { apiGet, apiPost } from "./apiClient";
import { clearSessionToken, setSessionToken } from "./authStorage";

export type LoginRole = AuthUser["accessTeam"];

interface LoginResponse {
  token: string;
  user: AuthUser;
}

export async function login(role: LoginRole, passcode: string): Promise<AuthUser> {
  const { status, data } = await apiPost<LoginResponse>("/api/auth/login", { role, passcode }, {
    timeoutMs: 30_000,
    skipAuth: true,
  });
  if (status !== 200 || !data.token) {
    throw new Error("Login failed");
  }
  setSessionToken(data.token);
  return data.user;
}

export async function fetchCurrentUser(): Promise<AuthUser> {
  const data = await apiGet<{ user: AuthUser }>("/api/auth/me");
  return data.user;
}

export async function logout(): Promise<void> {
  try {
    await apiPost("/api/auth/logout", {});
  } finally {
    clearSessionToken();
  }
}