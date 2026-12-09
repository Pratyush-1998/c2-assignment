// Mirrors the JSON returned by GET /api/health on the backend.

export interface HealthResponse {
  status: "ok";
  service: string;
  uptimeSeconds: number;
  timestamp: string;
}
