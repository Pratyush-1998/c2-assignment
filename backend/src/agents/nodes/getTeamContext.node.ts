import type { RunnableConfig } from "@langchain/core/runnables";
import { isTeam } from "../../config/teams.js";
import { HttpError } from "../../utils/errors.js";
import type { AgentStateType, AgentUpdate } from "../agentState.js";

// NODE 1: getTeamContext
// Reads the authenticated team and writes it into the state.
//
// The team arrives through the run config, set by KnowledgeAgent.ask() from the value that the
// authenticate middleware took from the API key. It is not part of the graph input, so the
// question (or anything else a user sends) cannot supply or change it. No other node writes `team`,
// and `team` is never put into a prompt.
export function getTeamContext(_state: AgentStateType, config: RunnableConfig): AgentUpdate {
  const team: unknown = config.configurable?.team;

  if (typeof team !== "string" || !isTeam(team)) {
    throw new HttpError(401, "Invalid or missing API key"); // fail closed
  }

  return { team, steps: ["getTeamContext"] };
}
