import { t } from "@/shared/i18n/translations";
import type { Locale, User } from "@/shared/types/models";

const POSTING_ROLES = new Set(["citizen", "reporter", "admin", "super_admin", "politician"]);
const ALERT_ROLES = new Set(["reporter", "admin", "super_admin", "politician"]);
const LIVE_ROLES = new Set(["reporter", "admin", "super_admin"]);
const MANAGER_ROLES = new Set(["super_admin", "admin"]);

export function canPublishFeed(user?: User | null) {
  if (!user?.role) return false;
  return POSTING_ROLES.has(user.role);
}

/** Urgent district alerts stay with reporters, politicians, and admins. */
export function canPostAlerts(user?: User | null) {
  if (!user?.role) return false;
  return ALERT_ROLES.has(user.role);
}

export function canManageReporters(user?: User | null) {
  if (!user?.role) return false;
  return MANAGER_ROLES.has(user.role);
}

/** Politicians only — schedule Live / Press meet (≥5 min) for admin approval */
export function canScheduleBroadcast(user?: User | null) {
  return isPolitician(user);
}

/** Instant live clip — reporters & admins (not citizens or politicians) */
export function canInstantLive(user?: User | null) {
  if (!user?.role) return false;
  return LIVE_ROLES.has(user.role);
}

export function isPolitician(user?: User | null) {
  return user?.role === "politician";
}

/** Politicians & reporters (plus admins) can create Circles */
export function canCreateCircle(user?: User | null) {
  if (!user?.role) return false;
  return (
    user.role === "politician" ||
    user.role === "reporter" ||
    user.role === "admin" ||
    user.role === "super_admin"
  );
}

export function roleLabel(role?: string, locale: Locale = "en") {
  switch (role) {
    case "super_admin":
      return t(locale, "roleSuperAdmin");
    case "admin":
      return t(locale, "roleAdmin");
    case "reporter":
      return t(locale, "roleReporter");
    case "politician":
      return t(locale, "rolePolitician");
    default:
      return t(locale, "roleCitizen");
  }
}
