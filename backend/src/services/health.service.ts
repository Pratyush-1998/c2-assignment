// Services hold the "real work". They know nothing about HTTP (no req/res),
// which makes them easy to reuse and test.

export interface HealthStatus {
  status: "ok";
  service: string;
  uptimeSeconds: number;
  timestamp: string;
}

export function getHealthStatus(): HealthStatus {
  return {
    status: "ok",
    service: "secure-knowledge-assistant-backend",
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  };
}
