export type Locale = "en" | "te" | "hi";

export interface Location {
  state: string;
  district: string;
  mandal: string;
  village: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
  avatar?: string;
  bio?: string;
  chatTheme?: string;
  /** Who appears in People list: village | mandal | district */
  chatPeopleScope?: "village" | "mandal" | "district";
  chatMessagePrivacy?: "everyone" | "contacts" | "nobody";
  chatReadReceipts?: boolean;
  chatShowAbout?: boolean;
  chatShowPhoto?: boolean;
  chatRingtone?: string;
  location: Location;
  language: Locale;
  verified: boolean;
  /** 0–100 activity/role score; ≥70 usually unlocks the Trusted badge */
  trustScore?: number;
  /** When true, admin controls Verified — auto trust rules won't flip it */
  verifiedLocked?: boolean;
  banned?: boolean;
  role: "citizen" | "reporter" | "admin" | "super_admin" | "politician";
  /** Role asked at registration; awaits super admin approval when pending */
  requestedRole?: "citizen" | "reporter" | "politician" | null;
  roleStatus?: "none" | "pending" | "approved" | "rejected";
  onboardingDone?: boolean;
  /** Private tour pack is loaded for this user */
  sampleDataActive?: boolean;
  /** User dismissed sample pack; do not auto-seed again */
  sampleDataCleared?: boolean;
  /** App chrome look (coastal, monsoon, warm, night, …) — per account */
  appearance?: string;
  colorScheme?: "light" | "dark" | string;
  joinedCircleIds: string[];
  createdAt: string;
  lastLat?: number | null;
  lastLng?: number | null;
  lastLocationLabel?: string | null;
  lastLoginAt?: string | null;
  /** UPI VPA for tipping reporters / local voices */
  upiVpa?: string | null;
  upiName?: string | null;
}

export type PostType = "news" | "incident" | "job" | "event" | "civic" | "general";

export interface Post {
  id: string;
  authorId: string;
  circleId?: string;
  type: PostType;
  title: string;
  body: string;
  mediaUrl?: string;
  mediaUrls?: string[];
  location: Location;
  language: Locale;
  likes: string[];
  comments: Comment[];
  reportCount: number;
  verifiedLocal: boolean;
  createdAt: string;
}

export interface Comment {
  id: string;
  authorId: string;
  body: string;
  createdAt: string;
}

export interface Circle {
  id: string;
  name: string;
  description: string;
  category: "politician" | "party" | "celebrity" | "community" | "civic" | "ward";
  coverUrl?: string;
  memberCount: number;
  verified: boolean;
  region: string;
  ownerId?: string | null;
}

export interface Job {
  id: string;
  title: string;
  company: string;
  location: Location;
  salary?: string;
  description: string;
  mediaUrl?: string;
  mediaUrls?: string[];
  status: "pending" | "approved" | "rejected";
  postedBy: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  posterName?: string;
  appliedByMe?: boolean;
  applicationCount?: number;
  /** Private sample card visible only to this signed-in user */
  isSample?: boolean;
}

export interface EventItem {
  id: string;
  title: string;
  description: string;
  location: Location;
  venue: string;
  startsAt: string;
  endsAt?: string;
  mediaUrl?: string;
  mediaUrls?: string[];
  organizerId: string;
  createdAt: string;
  goingCount?: number;
  maybeCount?: number;
  myRsvp?: "going" | "maybe" | null;
  /** Private sample card visible only to this signed-in user */
  isSample?: boolean;
}

export interface CivicReport {
  id: string;
  userId: string;
  category: "roads" | "water" | "electricity" | "sanitation" | "safety" | "other";
  title: string;
  description: string;
  mediaUrl?: string;
  mediaUrls?: string[];
  location: Location;
  status: "open" | "in_progress" | "resolved" | "closed";
  createdAt: string;
  reporterName?: string;
  /** Private sample card visible only to this signed-in user */
  isSample?: boolean;
}

export interface CivicReportUpdate {
  id: string;
  reportId: string;
  userId: string;
  authorName?: string;
  kind: "note" | "status";
  body: string;
  mediaUrl?: string;
  mediaUrls?: string[];
  status?: string;
  createdAt: string;
}

export interface LiveJoinRequest {
  id: string;
  postId: string;
  requesterId: string;
  hostId: string;
  status: "pending" | "approved" | "rejected" | "cancelled";
  note?: string;
  createdAt: string;
  reviewedAt?: string;
  requesterName?: string;
  requesterPhone?: string;
}

/** Unified Live broadcast + Press meet schedule */
export interface LiveSession {
  id: string;
  hostId: string;
  kind: "live" | "press_meet";
  title: string;
  description: string;
  scheduledAt: string;
  status: "pending" | "approved" | "rejected" | "live" | "ended" | "cancelled";
  mediaUrl?: string;
  postId?: string;
  location: Location;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
  startedAt?: string;
  endedAt?: string;
  createdAt: string;
  hostName?: string;
  hostPhone?: string;
}
