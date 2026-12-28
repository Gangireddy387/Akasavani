import type { LiveSession, User } from "@/shared/services/api-client";

export type AdminTab =
  | "jobs"
  | "broadcasts"
  | "civic"
  | "classifieds"
  | "alerts"
  | "events"
  | "circles"
  | "chat"
  | "reports"
  | "members"
  | "team"
  | "audit"
  | "payouts"
  | "ads"
  | "insights";

export type ReportedPost = {
  postId: string;
  title: string;
  body: string;
  mediaUrl?: string | null;
  district: string;
  reportCount: number;
  hidden: boolean;
  createdAt: string;
  authorName: string;
  authorPhone: string;
  latestReason?: string | null;
  autoFlag?: string | null;
};

export type PendingJob = {
  id: string;
  title: string;
  company: string;
  salary?: string;
  description: string;
  mediaUrl?: string;
  mediaUrls?: string[];
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  posterName?: string;
  posterPhone?: string;
  location: { district: string; mandal?: string };
};

export type { LiveSession, User };