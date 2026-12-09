import type { HealthResponse } from "../types/health";
import { apiGet } from "./apiClient";

export function fetchHealth(): Promise<HealthResponse> {
  return apiGet<HealthResponse>("/api/health");
}
