import { Badge, type BadgeColor } from "../../components/ui/Badge";
import { Card } from "../../components/ui/Card";
import type { KnowledgeSource, SourceStatus } from "../../types/dashboard";

const statusBadge: Record<SourceStatus, { color: BadgeColor; label: string }> = {
  connected: { color: "green", label: "Connected" },
  syncing: { color: "amber", label: "Syncing" },
  offline: { color: "red", label: "Offline" },
};

export function KnowledgeSourcesCard({ sources }: { sources: KnowledgeSource[] }) {
  return (
    <Card title="Knowledge sources" description="Where your documents come from">
      <ul className="divide-y divide-slate-100">
        {sources.map((source) => (
          <li key={source.id} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="truncate font-medium text-slate-800">{source.name}</p>
              <p className="text-xs text-slate-500">
                {source.type} · {source.documentCount} documents
              </p>
            </div>
            <Badge {...statusBadge[source.status]} />
          </li>
        ))}
      </ul>
    </Card>
  );
}
