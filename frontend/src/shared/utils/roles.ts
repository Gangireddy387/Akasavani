import type { User } from "@/shared/types/models";

export type AppRole = "citizen" | "reporter" | "admin" | "super_admin" | "politician";

const POSTING_ROLES = new Set(["reporter", "admin", "super_admin", "politician"]);
const MANAGER_ROLES = new Set(["super_admin", "admin"]);

export function canPublishFeed(user?: User | null) {
  if (!user?.role) return false;
  return POSTING_ROLES.has(user.role);
}

export function canManageReporters(user?: User | null) {
  if (!user?.role) return false;
  return MANAGER_ROLES.has(user.role);
}

/** Politicians only — schedule Live / Press meet (≥5 min) for admin approval */
export function canScheduleBroadcast(user?: User | null) {
  return isPolitician(user);
}

/** Instant live clip — reporters & admins (not politicians) */
export function canInstantLive(user?: User | null) {
  if (!canPublishFeed(user)) return false;
  return !isPolitician(user);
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

export function roleLabel(role?: string) {
  switch (role) {
    case "super_admin":
      return "Super admin";
    case "admin":
      return "Admin";
    case "reporter":
      return "Reporter";
    case "politician":
      return "Politician";
    default:
      return "Citizen";
  }
}
