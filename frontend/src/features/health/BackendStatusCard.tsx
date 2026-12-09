import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { useHealthCheck } from "../../hooks/useHealthCheck";

// A "feature" component: combines the hook (logic) with reusable UI pieces.

export function BackendStatusCard() {
  const { state, recheck } = useHealthCheck();

  return (
    <Card title="Backend status">
      <div className="flex items-center justify-between">
        <div className="space-y-1 text-sm text-slate-600">
          {state.status === "loading" && <Badge color="gray" label="Checking..." />}

          {state.status === "error" && (
            <>
              <Badge color="red" label="Offline" />
              <p>{state.message}</p>
            </>
          )}

          {state.status === "success" && (
            <>
              <Badge color="green" label="Online" />
              <p>Service: {state.data.service}</p>
              <p>Uptime: {state.data.uptimeSeconds}s</p>
            </>
          )}
        </div>

        <Button onClick={() => void recheck()} disabled={state.status === "loading"}>
          Re-check
        </Button>
      </div>
    </Card>
  );
}
