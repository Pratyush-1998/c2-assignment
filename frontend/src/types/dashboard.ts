import type { AnswerOutcome } from "./chat";

export type SourceStatus = "connected" | "syncing" | "offline";

export interface KnowledgeSource {
  id: string;
  name: string;
  type: string; // e.g. "SharePoint"
  documentCount: number;
  status: SourceStatus;
}

export interface RecentQuery {
  id: string;
  question: string;
  askedAt: string; // ISO date-time
  outcome: AnswerOutcome;
}

export interface TeamMember {
  id: string;
  name: string;
  role: string;
}

export interface TeamInfo {
  name: string;
  lead: string;
  memberCount: number;
  members: TeamMember[];
}

export interface DashboardSummary {
  totalDocuments: number;
  knowledgeSources: KnowledgeSource[];
  recentQueries: RecentQuery[];
  team: TeamInfo;
}
