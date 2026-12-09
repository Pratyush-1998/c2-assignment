import { Avatar } from "../../components/ui/Avatar";
import { Badge } from "../../components/ui/Badge";
import { Card } from "../../components/ui/Card";
import type { User } from "../../types/user";
import { formatDate } from "../../utils/formatters";

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-slate-800">{value}</dd>
    </div>
  );
}

export function ProfileCard({ user }: { user: User }) {
  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
          <Avatar name={user.name} size="lg" />
          <div>
            <h2 className="text-xl font-semibold text-slate-900">{user.name}</h2>
            <p className="text-sm text-slate-500">{user.email}</p>
            <div className="mt-2">
              <Badge color="indigo" label={user.role} />
            </div>
          </div>
        </div>
      </Card>

      <Card title="Employee details">
        <dl className="grid gap-5 sm:grid-cols-2">
          <DetailRow label="Employee name" value={user.name} />
          <DetailRow label="Employee ID" value={user.employeeId} />
          <DetailRow label="Department" value={user.department} />
          <DetailRow label="Team" value={user.team} />
          <DetailRow label="Role" value={user.role} />
          <DetailRow label="Location" value={user.location} />
          <DetailRow label="Joined" value={formatDate(user.joinedOn)} />
        </dl>
      </Card>

      <Card title="Knowledge access" description="You can search documents from these departments">
        <div className="flex flex-wrap gap-2">
          {user.accessibleDepartments.map((department) => (
            <Badge key={department} color="gray" label={department} />
          ))}
        </div>
      </Card>
    </div>
  );
}
