import { AsyncContent } from "../components/ui/AsyncContent";
import { PageContainer } from "../components/ui/PageContainer";
import { StatCard } from "../components/ui/StatCard";
import { KnowledgeSourcesCard } from "../features/dashboard/KnowledgeSourcesCard";
import { RecentQueriesCard } from "../features/dashboard/RecentQueriesCard";
import { TeamCard } from "../features/dashboard/TeamCard";
import { WelcomeBanner } from "../features/dashboard/WelcomeBanner";
import { BackendStatusCard } from "../features/health/BackendStatusCard";
import { useAsyncData } from "../hooks/useAsyncData";
import { useCurrentUser } from "../hooks/useCurrentUser";
import { getDashboardSummary } from "../services/dashboardService";

export default function DashboardPage() {
  const user = useCurrentUser();
  const summary = useAsyncData(getDashboardSummary);

  const firstName = user.status === "success" ? user.data.name.split(" ")[0] : undefined;
  const teamName = user.status === "success" ? user.data.team : undefined;

  return (
    <PageContainer title="Dashboard">
      <WelcomeBanner firstName={firstName} teamName={teamName} />

      <AsyncContent state={summary} loadingLabel="Loading dashboard...">
        {(data) => (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Total documents" value={data.totalDocuments} icon="document" />
              <StatCard label="Knowledge sources" value={data.knowledgeSources.length} icon="book" />
              <StatCard label="Recent queries" value={data.recentQueries.length} icon="chat" />
              <StatCard label="Team members" value={data.team.memberCount} icon="users" hint={data.team.name} />
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <KnowledgeSourcesCard sources={data.knowledgeSources} />
              <RecentQueriesCard queries={data.recentQueries} />
            </div>

            <TeamCard team={data.team} />
          </>
        )}
      </AsyncContent>

      <BackendStatusCard />
    </PageContainer>
  );
}
