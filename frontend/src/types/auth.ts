export type AccessTeam = "hr_key" | "finance_key" | "general_key";

export interface AuthUser {
  id: string;
  employeeId: string;
  name: string;
  email: string;
  department: string;
  teamLabel: string;
  accessTeam: AccessTeam;
  role: "Admin" | "Employee";
  location: string;
  joinedOn: string;
}

export const LOGIN_ROLES: Array<{ id: AccessTeam; label: string; description: string }> = [
  { id: "hr_key", label: "HR", description: "Company-wide public docs plus HR policies" },
  { id: "finance_key", label: "Finance", description: "Public docs plus Finance policies" },
  { id: "general_key", label: "General staff", description: "Public documents only" },
];