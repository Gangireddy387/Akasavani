import type { AdminTab } from "./types";

export const TAB_HOTKEYS: Record<string, AdminTab> = {
  "1": "jobs",
  "2": "broadcasts",
  "3": "reports",
  "4": "members",
  "5": "team",
};

export const ADMIN_TABS: {
  id: AdminTab;
  label: string;
  title: string;
  subtitle: string;
  countKey?: "jobs" | "broadcasts" | "reports";
}[] = [
  {
    id: "jobs",
    label: "Jobs",
    title: "Job approvals",
    subtitle: "Review citizen job posts before they go live",
    countKey: "jobs",
  },
  {
    id: "broadcasts",
    label: "Live / Press",
    title: "Live & press meets",
    subtitle: "Approve scheduled broadcasts from politicians",
    countKey: "broadcasts",
  },
  {
    id: "reports",
    label: "Reports",
    title: "Reported posts",
    subtitle: "Hide or delete posts flagged by the community",
    countKey: "reports",
  },
  {
    id: "members",
    label: "Add member",
    title: "Add posting member",
    subtitle: "Create an account for someone who has not registered yet",
  },
  {
    id: "team",
    label: "Team",
    title: "Team",
    subtitle: "Search people and approve reporter or politician requests",
  },
];

export function readAdminTab(): AdminTab {
  if (typeof window === "undefined") return "jobs";
  const h = window.location.hash.replace(/^#/, "");
  if (h === "broadcasts" || h === "reports" || h === "members" || h === "team" || h === "jobs") {
    return h;
  }
  return "jobs";
}

export function isTypingTarget(el: EventTarget | null) {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return el.isContentEditable;
}