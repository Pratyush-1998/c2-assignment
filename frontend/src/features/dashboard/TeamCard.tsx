import { Avatar } from "../../components/ui/Avatar";
import { Card } from "../../components/ui/Card";
import type { TeamInfo } from "../../types/dashboard";

export function TeamCard({ team }: { team: TeamInfo }) {
  return (
    <Card title="Your team" description={`${team.name} · Lead: ${team.lead} · ${team.memberCount} members`}>
      <ul className="grid gap-3 sm:grid-cols-2">
        {team.members.map((member) => (
          <li key={member.id} className="flex items-center gap-3">
            <Avatar name={member.name} size="sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-800">{member.name}</p>
              <p className="truncate text-xs text-slate-500">{member.role}</p>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
