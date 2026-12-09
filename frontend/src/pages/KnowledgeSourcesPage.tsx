import { useMemo, useState } from "react";
import { AsyncContent } from "../components/ui/AsyncContent";
import { EmptyState } from "../components/ui/EmptyState";
import { Input } from "../components/ui/Input";
import { PageContainer } from "../components/ui/PageContainer";
import { Select } from "../components/ui/Select";
import { DocumentList } from "../features/documents/DocumentList";
import { useAsyncData } from "../hooks/useAsyncData";
import { getDocuments } from "../services/documentService";
import { DEPARTMENTS } from "../types/document";

export default function KnowledgeSourcesPage() {
  const documents = useAsyncData(getDocuments);
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("");

  const filtered = useMemo(() => {
    if (documents.status !== "success") return [];
    const term = search.trim().toLowerCase();

    return documents.data.filter(
      (doc) =>
        (department === "" || doc.department === department) &&
        (term === "" || doc.name.toLowerCase().includes(term)),
    );
  }, [documents, search, department]);

  return (
    <PageContainer title="Knowledge Sources" description="Documents the assistant can use to answer questions.">
      <div className="flex flex-col gap-3 sm:flex-row">
        <Input
          type="search"
          aria-label="Search documents"
          placeholder="Search by document name..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select
          aria-label="Filter by department"
          value={department}
          onChange={(e) => setDepartment(e.target.value)}
          className="sm:w-56"
        >
          <option value="">All departments</option>
          {DEPARTMENTS.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </Select>
      </div>

      <AsyncContent state={documents} loadingLabel="Loading documents...">
        {() =>
          filtered.length > 0 ? (
            <DocumentList documents={filtered} />
          ) : (
            <EmptyState icon="document" title="No documents found" description="Try a different search or department." />
          )
        }
      </AsyncContent>
    </PageContainer>
  );
}
