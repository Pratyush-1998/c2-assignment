import type { Team } from "../config/teams.js";

export interface AuthUserProfile {
  id: string;
  employeeId: string;
  name: string;
  email: string;
  department: string;
  teamLabel: string;
  accessTeam: Team;
  role: "Admin" | "Employee";
  location: string;
  joinedOn: string;
}

const profiles: Record<Team, AuthUserProfile> = {
  hr_key: {
    id: "user-hr",
    employeeId: "EMP-10001",
    name: "Priya Menon",
    email: "priya.menon@example.com",
    department: "Human Resources",
    teamLabel: "HR Operations",
    accessTeam: "hr_key",
    role: "Admin",
    location: "Bengaluru, India",
    joinedOn: "2021-04-12",
  },
  finance_key: {
    id: "user-finance",
    employeeId: "EMP-10002",
    name: "Rohan Kapoor",
    email: "rohan.kapoor@example.com",
    department: "Finance",
    teamLabel: "Corporate Finance",
    accessTeam: "finance_key",
    role: "Admin",
    location: "Mumbai, India",
    joinedOn: "2020-08-03",
  },
  general_key: {
    id: "user-general",
    employeeId: "EMP-10004",
    name: "Meera Iyer",
    email: "meera.iyer@example.com",
    department: "Operations",
    teamLabel: "All Staff",
    accessTeam: "general_key",
    role: "Employee",
    location: "Hyderabad, India",
    joinedOn: "2023-01-09",
  },
};

export function profileForTeam(team: Team): AuthUserProfile {
  return profiles[team];
}