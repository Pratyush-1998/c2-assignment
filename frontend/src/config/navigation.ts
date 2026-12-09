import type { IconName } from "../components/ui/Icon";

// One list drives both the sidebar links and the page title in the header.

export interface NavItem {
  label: string;
  path: string;
  icon: IconName;
  adminOnly?: boolean;
}

export const navItems: NavItem[] = [
  { label: "Dashboard", path: "/", icon: "home" },
  { label: "AI Chat Assistant", path: "/chat", icon: "chat" },
  { label: "Knowledge Sources", path: "/sources", icon: "book" },
  { label: "Document Management", path: "/admin", icon: "upload", adminOnly: true },
  { label: "My Profile", path: "/profile", icon: "user" },
];
