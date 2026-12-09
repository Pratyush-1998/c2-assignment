import { useCallback, useEffect, useState } from "react";
import { fetchHealth } from "../services/healthService";
import type { HealthResponse } from "../types/health";

// A custom hook: reusable logic (state + effects) separated from the UI.

type HealthState =
  | { status: "loading" }
  | { status: "success"; data: HealthResponse }
  | { status: "error"; message: string };

export function useHealthCheck() {
  const [state, setState] = useState<HealthState>({ status: "loading" });

  const check = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const data = await fetchHealth();
      setState({ status: "success", data });
    } catch {
      setState({ status: "error", message: "Cannot reach the backend. Is it running?" });
    }
  }, []);

  useEffect(() => {
    void check();
  }, [check]);

  return { state, recheck: check };
}
