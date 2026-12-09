import { Badge } from "../../components/ui/Badge";
import { Icon } from "../../components/ui/Icon";
import type { Citation } from "../../types/chat";

// One source document + section that supports an answer. `index` matches the [1], [2] markers in the text.

export function CitationCard({ citation, index }: { citation: Citation; index: number }) {
  return (
    <li className="rounded-md border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-start gap-3">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-700">
          {index}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Icon name="document" className="h-4 w-4 text-slate-500" />
            <span className="text-sm font-medium text-slate-800">{citation.documentName}</span>
            <Badge color="gray" label={`v${citation.version}`} />
          </div>
          <p className="mt-1 text-xs text-slate-500">{citation.section}</p>
          <blockquote className="mt-2 border-l-2 border-indigo-300 pl-3 text-xs italic text-slate-600">
            “{citation.excerpt}”
          </blockquote>
        </div>
      </div>
    </li>
  );
}
