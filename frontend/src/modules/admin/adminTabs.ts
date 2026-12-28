import type { DictKey } from "@/shared/i18n/translations";
import type { AdminTab } from "./types";

export const TAB_HOTKEYS: Record<string, AdminTab> = {
  "1": "jobs",
  "2": "broadcasts",
  "3": "civic",
  "4": "classifieds",
  "5": "alerts",
  "6": "circles",
  "7": "chat",
  "8": "reports",
  "9": "members",
  "0": "team",
};

export const ADMIN_TABS: {
  id: AdminTab;
  labelKey: DictKey;
  titleKey: DictKey;
  subtitleKey: DictKey;
  countKey?: "jobs" | "broadcasts" | "civic" | "classifieds" | "alerts" | "events" | "chat" | "reports";
  superAdminOnly?: boolean;
}[] = [
  {
    id: "jobs",
    labelKey: "jobs",
    titleKey: "adminJobs",
    subtitleKey: "jobApprovalsHint",
    countKey: "jobs",
  },
  {
    id: "broadcasts",
    labelKey: "adminBroadcasts",
    titleKey: "adminBroadcasts",
    subtitleKey: "livePressHint",
    countKey: "broadcasts",
  },
  {
    id: "civic",
    labelKey: "civic",
    titleKey: "adminCivic",
    subtitleKey: "civicDeskHint",
    countKey: "civic",
  },
  {
    id: "classifieds",
    labelKey: "classifieds",
    titleKey: "adminClassifieds",
    subtitleKey: "classifiedsDeskHint",
    countKey: "classifieds",
  },
  {
    id: "alerts",
    labelKey: "alerts",
    titleKey: "adminAlerts",
    subtitleKey: "alertsDeskHint",
    countKey: "alerts",
  },
  {
    id: "events",
    labelKey: "events",
    titleKey: "adminEvents",
    subtitleKey: "eventsDeskHint",
    countKey: "events",
  },
  {
    id: "circles",
    labelKey: "circles",
    titleKey: "adminCircles",
    subtitleKey: "circlesDeskHint",
  },
  {
    id: "chat",
    labelKey: "messages",
    titleKey: "adminChat",
    subtitleKey: "chatDeskHint",
    countKey: "chat",
  },
  {
    id: "reports",
    labelKey: "adminReports",
    titleKey: "adminReports",
    subtitleKey: "reportedPostsHint",
    countKey: "reports",
  },
  {
    id: "members",
    labelKey: "adminMembers",
    titleKey: "addPostingMember",
    subtitleKey: "addMemberHint",
  },
  {
    id: "team",
    labelKey: "adminTeam",
    titleKey: "adminTeam",
    subtitleKey: "teamHint",
  },
  {
    id: "audit",
    labelKey: "adminAudit",
    titleKey: "adminAudit",
    subtitleKey: "auditDeskHint",
  },
  {
    id: "payouts",
    labelKey: "adminPayouts",
    titleKey: "adminPayouts",
    subtitleKey: "payoutsDeskHint",
  },
  {
    id: "ads",
    labelKey: "adminAds",
    titleKey: "adminAds",
    subtitleKey: "adsDeskHint",
    superAdminOnly: true,
  },
  {
    id: "insights",
    labelKey: "adminInsights",
    titleKey: "adminInsights",
    subtitleKey: "insightsHint",
    superAdminOnly: true,
  },
];

export function readAdminTab(): AdminTab {
  if (typeof window === "undefined") return "jobs";
  const h = window.location.hash.replace(/^#/, "");
  if (
    h === "broadcasts" ||
    h === "civic" ||
    h === "classifieds" ||
    h === "alerts" ||
    h === "events" ||
    h === "circles" ||
    h === "chat" ||
    h === "reports" ||
    h === "members" ||
    h === "team" ||
    h === "audit" ||
    h === "payouts" ||
    h === "ads" ||
    h === "insights" ||
    h === "jobs"
  ) {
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
