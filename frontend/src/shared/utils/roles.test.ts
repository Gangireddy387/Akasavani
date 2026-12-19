import { describe, expect, it } from "vitest";
import type { User } from "@/shared/types/models";
import {
  canCreateCircle,
  canInstantLive,
  canManageReporters,
  canPostAlerts,
  canPublishFeed,
  canScheduleBroadcast,
  roleLabel,
} from "./roles";

function user(role: User["role"]): User {
  return {
    id: "u1",
    name: "Test",
    email: "t@example.com",
    phone: "",
    location: {
      state: "Andhra Pradesh",
      district: "YSR Kadapa",
      mandal: "",
      village: "",
    },
    language: "en",
    verified: false,
    role,
    joinedCircleIds: [],
    createdAt: new Date().toISOString(),
  };
}

describe("roles", () => {
  it("lets signed-in residents publish local feed posts", () => {
    expect(canPublishFeed(user("citizen"))).toBe(true);
    expect(canPublishFeed(user("reporter"))).toBe(true);
    expect(canPublishFeed(user("politician"))).toBe(true);
    expect(canPublishFeed(user("admin"))).toBe(true);
  });

  it("keeps urgent alerts off citizen accounts", () => {
    expect(canPostAlerts(user("citizen"))).toBe(false);
    expect(canPostAlerts(user("reporter"))).toBe(true);
    expect(canPostAlerts(user("politician"))).toBe(true);
    expect(canPostAlerts(user("admin"))).toBe(true);
  });

  it("canManageReporters for managers only", () => {
    expect(canManageReporters(user("reporter"))).toBe(false);
    expect(canManageReporters(user("admin"))).toBe(true);
    expect(canManageReporters(user("super_admin"))).toBe(true);
  });

  it("politicians schedule; reporters go instant live", () => {
    expect(canScheduleBroadcast(user("politician"))).toBe(true);
    expect(canInstantLive(user("politician"))).toBe(false);
    expect(canInstantLive(user("citizen"))).toBe(false);
    expect(canInstantLive(user("reporter"))).toBe(true);
  });

  it("canCreateCircle for civic roles", () => {
    expect(canCreateCircle(user("citizen"))).toBe(false);
    expect(canCreateCircle(user("reporter"))).toBe(true);
  });

  it("roleLabel maps known roles", () => {
    expect(roleLabel("super_admin")).toBe("Super admin");
    expect(roleLabel("citizen")).toBe("Citizen");
  });
});
