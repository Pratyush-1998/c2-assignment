import type { User } from "../types/user";
import { fetchCurrentUser } from "./authService";

function toUser(profile: Awaited<ReturnType<typeof fetchCurrentUser>>): User {
  return {
    id: profile.id,
    employeeId: profile.employeeId,
    name: profile.name,
    email: profile.email,
    department: profile.department as User["department"],
    team: profile.teamLabel,
    role: profile.role,
    location: profile.location,
    joinedOn: profile.joinedOn,
    accessibleDepartments:
      profile.accessTeam === "general_key"
        ? ["Human Resources", "Engineering", "Finance", "Operations"]
        : [profile.department as User["department"]],
    accessTeam: profile.accessTeam,
  };
}

export async function getCurrentUser(): Promise<User> {
  return toUser(await fetchCurrentUser());
}