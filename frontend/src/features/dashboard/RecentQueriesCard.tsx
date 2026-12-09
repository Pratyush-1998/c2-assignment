import { Link } from "react-router-dom";
import { Badge } from "../../components/ui/Badge";
import { Card } from "../../components/ui/Card";
import type { RecentQuery } from "../../types/dashboard";
import { formatDateTime } from "../../utils/formatters";

export function RecentQueriesCard({ queries }: { queries: RecentQuery[] }) {
  return (
    <Card
      title="Recent queries"
      description="Your latest questions"
      action={
        <Link to="/chat" className="text-sm font-medium text-indigo-600 hover:text-indigo-800">
          Ask a question
        </Link>
      }
    >
      <ul className="divide-y divide-slate-100">
        {queries.map((query) => (
          <li key={query.id} className="flex items-start justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-800">{query.question}</p>
              <p className="text-xs text-slate-500">{formatDateTime(query.askedAt)}</p>
            </div>
            {query.outcome === "answered" ? (
              <Badge color="green" label="Answered" />
            ) : (
              <Badge color="amber" label="No answer" />
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
