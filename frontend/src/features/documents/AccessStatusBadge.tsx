import { Badge, type BadgeColor } from "../../components/ui/Badge";
import type { AccessStatus } from "../../types/document";

const accessBadge: Record<AccessStatus, { color: BadgeColor; label: string }> = {
  granted: { color: "green", label: "Access granted" },
  restricted: { color: "red", label: "Restricted" },
  pending: { color: "amber", label: "Request pending" },
};

export function AccessStatusBadge({ status }: { status: AccessStatus }) {
  return <Badge {...accessBadge[status]} />;
}
