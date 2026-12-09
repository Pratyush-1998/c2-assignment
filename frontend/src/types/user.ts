import type { Department } from "./document";
import type { AccessTeam } from "./auth";

export type UserRole = "Employee" | "Team Lead" | "Admin";

export interface User {
  id: string;
  employeeId: string;
  name: string;
  email: string;
  department: Department;
  team: string;
  role: UserRole;
  location: string;
  joinedOn: string; // ISO date
  accessibleDepartments: Department[];
  accessTeam: AccessTeam;
}
