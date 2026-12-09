import { ButtonLink } from "../components/ui/ButtonLink";
import { EmptyState } from "../components/ui/EmptyState";
import { PageContainer } from "../components/ui/PageContainer";

export default function NotFoundPage() {
  return (
    <PageContainer title="Page not found">
      <EmptyState icon="question" title="This page does not exist" description="Check the address or go back to the dashboard." />
      <ButtonLink to="/">Back to dashboard</ButtonLink>
    </PageContainer>
  );
}
