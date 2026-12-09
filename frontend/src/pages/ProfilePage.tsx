import { AsyncContent } from "../components/ui/AsyncContent";
import { PageContainer } from "../components/ui/PageContainer";
import { ProfileCard } from "../features/profile/ProfileCard";
import { useCurrentUser } from "../hooks/useCurrentUser";

export default function ProfilePage() {
  const user = useCurrentUser();

  return (
    <PageContainer title="My Profile">
      <div className="max-w-3xl">
        <AsyncContent state={user} loadingLabel="Loading profile...">
          {(currentUser) => <ProfileCard user={currentUser} />}
        </AsyncContent>
      </div>
    </PageContainer>
  );
}
