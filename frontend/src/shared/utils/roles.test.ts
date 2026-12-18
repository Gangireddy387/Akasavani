import { describe, expect, it } from "vitest";
import type { User } from "@/shared/types/models";
import {
  canCreateCircle,
  canInstantLive,
  canManageReporters,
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
  it("canPublishFeed for reporter/admin/politician only", () => {
    expect(canPublishFeed(user("citizen"))).toBe(false);
    expect(canPublishFeed(user("reporter"))).toBe(true);
    expect(canPublishFeed(user("politician"))).toBe(true);
    expect(canPublishFeed(user("admin"))).toBe(true);
  });

  it("canManageReporters for managers only", () => {
    expect(canManageReporters(user("reporter"))).toBe(false);
    expect(canManageReporters(user("admin"))).toBe(true);
    expect(canManageReporters(user("super_admin"))).toBe(true);
  });

  it("politicians schedule; reporters go instant live", () => {
    expect(canScheduleBroadcast(user("politician"))).toBe(true);
    expect(canInstantLive(user("politician"))).toBe(false);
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
