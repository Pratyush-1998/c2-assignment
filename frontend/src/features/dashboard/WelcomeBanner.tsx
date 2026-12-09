import { ButtonLink } from "../../components/ui/ButtonLink";

interface WelcomeBannerProps {
  firstName?: string;
  teamName?: string;
}

export function WelcomeBanner({ firstName, teamName }: WelcomeBannerProps) {
  return (
    <div className="rounded-lg bg-gradient-to-r from-indigo-600 to-indigo-800 p-6 text-white shadow-sm sm:p-8">
      <h2 className="text-2xl font-bold">Welcome back{firstName ? `, ${firstName}` : ""}!</h2>
      <p className="mt-2 max-w-xl text-indigo-100">
        Ask questions about company documents and get answers with citations.
        {teamName ? ` You are viewing knowledge available to ${teamName}.` : ""}
      </p>
      <ButtonLink to="/chat" variant="secondary" className="mt-5">
        Ask the assistant
      </ButtonLink>
    </div>
  );
}
