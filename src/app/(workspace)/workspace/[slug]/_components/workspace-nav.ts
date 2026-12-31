import {
  BarChart2, BookOpen, CheckSquare, FileAudio, Home, KeyRound, Plug, Plus, Search, Settings, Sparkles,
  type LucideIcon,
} from "lucide-react";

/** The signed-in person, as loaded by the workspace layout. */
export interface ShellUser {
  id: string;
  name: string;
  email: string;
  image?: string | null;
}

export interface NavItem {
  href: string;
  label: string;
  /** Used where space is tight, such as the tab bar. */
  shortLabel: string;
  icon: LucideIcon;
  /** Only active on this exact address, not on the pages below it. */
  exact: boolean;
}

/** Every screen of a workspace, shared by the sidebar, the tab bar and the "More" menu. */
export function getWorkspaceNav(slug: string, isAppAdmin: boolean) {
  const base = `/workspace/${slug}`;
  const item = (path: string, label: string, icon: LucideIcon, options: Partial<NavItem> = {}): NavItem => ({
    href: `${base}${path}`,
    label,
    shortLabel: label,
    icon,
    exact: false,
    ...options,
  });

  return {
    home: item("", "Home", Home, { exact: true }),
    upload: item("/upload", "Upload Meeting", Plus, { shortLabel: "New" }),
    meetings: item("/meetings", "Meetings", FileAudio),
    askAi: item("/ai-chat", "Ask Workspace AI", Sparkles, { shortLabel: "Ask AI" }),
    tasks: item("/tasks", "Tasks Board", CheckSquare, { shortLabel: "Tasks" }),
    analytics: item("/analytics", "Analytics", BarChart2),
    search: item("/search", "Search", Search),
    settings: item("/settings", "Settings", Settings, { exact: true }),
    vocabulary: item("/settings/vocabulary", "AI Calibration", BookOpen, { exact: true }),
    integrations: item("/settings/integrations", "Integrations", Plug, { exact: true }),
    apiKeys: isAppAdmin ? item("/settings/keys", "API Key Pool", KeyRound, { exact: true, shortLabel: "API Keys" }) : null,
  };
}

export function isNavItemActive(pathname: string, { href, exact }: NavItem): boolean {
  return pathname === href || (!exact && pathname.startsWith(`${href}/`));
}
