import { AsyncContent } from "../components/ui/AsyncContent";
import { EmptyState } from "../components/ui/EmptyState";
import { PageContainer } from "../components/ui/PageContainer";
import { UploadDocumentForm } from "../features/admin/UploadDocumentForm";
import { useCurrentUser } from "../hooks/useCurrentUser";

export default function AdminPage() {
  const user = useCurrentUser();

  return (
    <PageContainer title="Document Management" description="Upload documents and choose which teams can access them.">
      <AsyncContent state={user}>
        {(currentUser) =>
          // UX only. The backend must enforce this permission in a later phase.
          currentUser.role === "Admin" ? (
            <UploadDocumentForm />
          ) : (
            <EmptyState icon="lock" title="Admin access required" description="Ask an administrator to upload documents." />
          )
        }
      </AsyncContent>
    </PageContainer>
  );
}
