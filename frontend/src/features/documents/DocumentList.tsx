import type { KnowledgeDocument } from "../../types/document";
import { formatDate } from "../../utils/formatters";
import { AccessStatusBadge } from "./AccessStatusBadge";

// Responsive: a table on medium+ screens, stacked cards on phones.

export function DocumentList({ documents }: { documents: KnowledgeDocument[] }) {
  return (
    <>
      {/* Table (md and up) */}
      <div className="hidden overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm md:block">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Document</th>
              <th scope="col" className="px-4 py-3 font-medium">Department</th>
              <th scope="col" className="px-4 py-3 font-medium">Version</th>
              <th scope="col" className="px-4 py-3 font-medium">Last updated</th>
              <th scope="col" className="px-4 py-3 font-medium">Access</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {documents.map((doc) => (
              <tr key={doc.id}>
                <td className="px-4 py-3">
                  <p className="font-medium text-slate-800">{doc.name}</p>
                  <p className="text-xs text-slate-500">{doc.description}</p>
                </td>
                <td className="px-4 py-3 text-slate-600">{doc.department}</td>
                <td className="px-4 py-3 text-slate-600">v{doc.version}</td>
                <td className="whitespace-nowrap px-4 py-3 text-slate-600">{formatDate(doc.lastUpdated)}</td>
                <td className="px-4 py-3">
                  <AccessStatusBadge status={doc.accessStatus} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Cards (below md) */}
      <ul className="space-y-3 md:hidden">
        {documents.map((doc) => (
          <li key={doc.id} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <p className="font-medium text-slate-800">{doc.name}</p>
              <AccessStatusBadge status={doc.accessStatus} />
            </div>
            <p className="mt-1 text-xs text-slate-500">{doc.description}</p>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
              <div>
                <dt className="text-slate-400">Department</dt>
                <dd className="text-slate-700">{doc.department}</dd>
              </div>
              <div>
                <dt className="text-slate-400">Version</dt>
                <dd className="text-slate-700">v{doc.version}</dd>
              </div>
              <div>
                <dt className="text-slate-400">Updated</dt>
                <dd className="text-slate-700">{formatDate(doc.lastUpdated)}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}
