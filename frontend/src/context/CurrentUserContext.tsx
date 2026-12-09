import { createContext, type ReactNode } from "react";
import { useAsyncData, type AsyncState } from "../hooks/useAsyncData";
import { getCurrentUser } from "../services/userService";
import type { User } from "../types/user";

// Loads the logged-in user ONCE and shares it with the whole app
// (header, dashboard, profile...) instead of fetching it in every component.

export const CurrentUserContext = createContext<AsyncState<User>>({ status: "loading" });

export function CurrentUserProvider({ children }: { children: ReactNode }) {
  const state = useAsyncData(getCurrentUser);

  return <CurrentUserContext.Provider value={state}>{children}</CurrentUserContext.Provider>;
}
