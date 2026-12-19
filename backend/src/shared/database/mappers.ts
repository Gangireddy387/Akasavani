import type {
  Circle,
  CivicReport,
  EventItem,
  Job,
  LiveSession,
  Location,
  Post,
  User,
} from "../types/models.js";
import { toIsoTimestamp } from "../time/isoTimestamp.js";

function locationFromRow(row: {
  state: string;
  district: string;
  mandal: string;
  village: string;
}): Location {
  return {
    state: row.state,
    district: row.district,
    mandal: row.mandal,
    village: row.village,
  };
}

export function mapUser(row: Record<string, unknown>): Omit<User, "passwordHash"> & {
  passwordHash?: string;
} {
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email || ""),
    phone: String(row.phone || ""),
    passwordHash: row.password_hash ? String(row.password_hash) : undefined,
    avatar: row.avatar ? String(row.avatar) : undefined,
    bio: row.bio ? String(row.bio) : undefined,
    chatTheme: row.chat_theme ? String(row.chat_theme) : "leaf",
    chatPeopleScope: (row.chat_people_scope
      ? String(row.chat_people_scope)
      : "village") as User["chatPeopleScope"],
    chatMessagePrivacy: (row.chat_message_privacy
      ? String(row.chat_message_privacy)
      : "everyone") as User["chatMessagePrivacy"],
    chatReadReceipts:
      row.chat_read_receipts === undefined || row.chat_read_receipts === null
        ? true
        : Boolean(row.chat_read_receipts),
    chatShowAbout:
      row.chat_show_about === undefined || row.chat_show_about === null
        ? true
        : Boolean(row.chat_show_about),
    chatShowPhoto:
      row.chat_show_photo === undefined || row.chat_show_photo === null
        ? true
        : Boolean(row.chat_show_photo),
    chatRingtone: row.chat_ringtone ? String(row.chat_ringtone) : "classic",
    location: locationFromRow({
      state: String(row.state),
      district: String(row.district),
      mandal: String(row.mandal ?? ""),
      village: String(row.village ?? ""),
    }),
    language: (row.language as User["language"]) || "en",
    verified: Boolean(row.verified),
    trustScore: Number(row.trust_score ?? 0),
    verifiedLocked: Boolean(row.verified_locked),
    banned: Boolean(row.banned),
    role: row.role as User["role"],
    requestedRole: row.requested_role
      ? (String(row.requested_role) as User["requestedRole"])
      : null,
    roleStatus: (row.role_status
      ? String(row.role_status)
      : "none") as User["roleStatus"],
    onboardingDone: Boolean(row.onboarding_done),
    sampleDataActive: Boolean(row.sample_data_active),
    sampleDataCleared: Boolean(row.sample_data_cleared),
    appearance: row.appearance ? String(row.appearance) : "coastal",
    colorScheme: row.color_scheme ? String(row.color_scheme) : "light",
    joinedCircleIds: Array.isArray(row.joined_circle_ids)
      ? (row.joined_circle_ids as string[])
      : [],
    createdAt: toIsoTimestamp(row.created_at),
    lastLat: row.last_lat != null ? Number(row.last_lat) : null,
    lastLng: row.last_lng != null ? Number(row.last_lng) : null,
    lastLocationLabel: row.last_location_label ? String(row.last_location_label) : null,
    lastLoginAt: row.last_login_at
      ? toIsoTimestamp(row.last_login_at)
      : null,
    upiVpa: row.upi_vpa ? String(row.upi_vpa) : null,
    upiName: row.upi_name ? String(row.upi_name) : null,
  };
}

export function mapCircle(row: Record<string, unknown>): Circle {
  return {
    id: String(row.id),
    name: String(row.name),
    description: String(row.description ?? ""),
    category: row.category as Circle["category"],
    coverUrl: row.cover_url ? String(row.cover_url) : undefined,
    memberCount: Number(row.member_count ?? 0),
    verified: Boolean(row.verified),
    region: String(row.region ?? ""),
    ownerId: row.owner_id ? String(row.owner_id) : null,
  };
}

export function mapPost(row: Record<string, unknown>, extras?: Partial<Post>): Post {
  const mediaUrls = parseMediaUrls(row);
  return {
    id: String(row.id),
    authorId: String(row.author_id),
    circleId: row.circle_id ? String(row.circle_id) : undefined,
    type: row.type as Post["type"],
    title: String(row.title),
    body: String(row.body),
    mediaUrl: mediaUrls[0] || (row.media_url ? String(row.media_url) : undefined),
    mediaUrls: mediaUrls.length ? mediaUrls : undefined,
    location: locationFromRow({
      state: String(row.state),
      district: String(row.district),
      mandal: String(row.mandal ?? ""),
      village: String(row.village ?? ""),
    }),
    language: (row.language as Post["language"]) || "en",
    likes: (extras?.likes as string[]) || [],
    comments: extras?.comments || [],
    reportCount: Number(row.report_count ?? 0),
    verifiedLocal: Boolean(row.verified_local),
    createdAt: toIsoTimestamp(row.created_at),
  };
}

export function mapJob(row: Record<string, unknown>): Job {
  const statusRaw = String(row.status || "approved");
  const status =
    statusRaw === "pending" || statusRaw === "rejected" || statusRaw === "approved"
      ? statusRaw
      : "approved";
  const mediaUrls = parseMediaUrls(row);
  return {
    id: String(row.id),
    title: String(row.title),
    company: String(row.company),
    salary: row.salary ? String(row.salary) : undefined,
    description: String(row.description),
    mediaUrl: mediaUrls[0],
    mediaUrls: mediaUrls.length ? mediaUrls : undefined,
    status,
    location: locationFromRow({
      state: String(row.state),
      district: String(row.district),
      mandal: String(row.mandal ?? ""),
      village: String(row.village ?? ""),
    }),
    postedBy: String(row.posted_by),
    reviewedBy: row.reviewed_by ? String(row.reviewed_by) : undefined,
    reviewedAt: row.reviewed_at
      ? toIsoTimestamp(row.reviewed_at)
      : undefined,
    createdAt: toIsoTimestamp(row.created_at),
    posterName: row.poster_name ? String(row.poster_name) : undefined,
    appliedByMe:
      row.applied_by_me === undefined ? undefined : Boolean(row.applied_by_me),
    applicationCount:
      row.application_count === undefined
        ? undefined
        : Number(row.application_count),
    isSample: Boolean(row.is_sample),
  };
}

function parseMediaUrls(row: Record<string, unknown>): string[] {
  const raw = row.media_urls;
  let list: string[] = [];
  if (Array.isArray(raw)) {
    list = raw.map((u) => String(u)).filter(Boolean);
  } else if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed.map((u) => String(u)).filter(Boolean);
    } catch {
      list = [];
    }
  }
  if (!list.length && row.media_url) list = [String(row.media_url)];
  return list;
}

export function mapEvent(row: Record<string, unknown>): EventItem {
  const mediaUrls = parseMediaUrls(row);
  return {
    id: String(row.id),
    title: String(row.title),
    description: String(row.description),
    venue: String(row.venue),
    startsAt: toIsoTimestamp(row.starts_at),
    endsAt: row.ends_at ? toIsoTimestamp(row.ends_at) : undefined,
    mediaUrl: mediaUrls[0],
    mediaUrls: mediaUrls.length ? mediaUrls : undefined,
    location: locationFromRow({
      state: String(row.state),
      district: String(row.district),
      mandal: String(row.mandal ?? ""),
      village: String(row.village ?? ""),
    }),
    organizerId: String(row.organizer_id),
    createdAt: toIsoTimestamp(row.created_at),
    goingCount: row.going_count != null ? Number(row.going_count) : 0,
    maybeCount: row.maybe_count != null ? Number(row.maybe_count) : 0,
    myRsvp:
      row.my_rsvp === "going" || row.my_rsvp === "maybe"
        ? row.my_rsvp
        : null,
    isSample: Boolean(row.is_sample),
  };
}

export function mapCivic(row: Record<string, unknown>): CivicReport {
  const mediaUrls = parseMediaUrls(row);
  return {
    id: String(row.id),
    userId: String(row.user_id),
    category: row.category as CivicReport["category"],
    title: String(row.title),
    description: String(row.description),
    mediaUrl: mediaUrls[0],
    mediaUrls: mediaUrls.length ? mediaUrls : undefined,
    location: locationFromRow({
      state: String(row.state),
      district: String(row.district),
      mandal: String(row.mandal ?? ""),
      village: String(row.village ?? ""),
    }),
    status: row.status as CivicReport["status"],
    createdAt: toIsoTimestamp(row.created_at),
    reporterName: row.reporter_name ? String(row.reporter_name) : undefined,
    isSample: Boolean(row.is_sample),
  };
}

export function mapCivicUpdate(row: Record<string, unknown>) {
  const mediaUrls = parseMediaUrls(row);
  return {
    id: String(row.id),
    reportId: String(row.report_id),
    userId: String(row.user_id),
    authorName: row.author_name ? String(row.author_name) : undefined,
    kind: (row.kind === "status" ? "status" : "note") as "note" | "status",
    body: String(row.body || ""),
    mediaUrl: mediaUrls[0],
    mediaUrls: mediaUrls.length ? mediaUrls : undefined,
    status: row.status ? String(row.status) : undefined,
    createdAt: toIsoTimestamp(row.created_at),
  };
}

export function publicUserFromRow(row: Record<string, unknown>) {
  const showAbout =
    row.chat_show_about === undefined || row.chat_show_about === null
      ? true
      : Boolean(row.chat_show_about);
  const showPhoto =
    row.chat_show_photo === undefined || row.chat_show_photo === null
      ? true
      : Boolean(row.chat_show_photo);
  return {
    id: String(row.id),
    name: String(row.name),
    avatar: showPhoto && row.avatar ? String(row.avatar) : undefined,
    bio: showAbout && row.bio ? String(row.bio) : undefined,
    verified: Boolean(row.verified),
    trustScore: Number(row.trust_score ?? 0),
    verifiedLocked: Boolean(row.verified_locked),
    role: String(row.role),
    upiVpa: row.upi_vpa ? String(row.upi_vpa) : null,
    upiName: row.upi_name ? String(row.upi_name) : null,
    location: locationFromRow({
      state: String(row.state),
      district: String(row.district),
      mandal: String(row.mandal ?? ""),
      village: String(row.village ?? ""),
    }),
  };
}

export function mapLiveSession(row: Record<string, unknown>): LiveSession {
  return {
    id: String(row.id),
    hostId: String(row.host_id),
    kind: row.kind as LiveSession["kind"],
    title: String(row.title),
    description: String(row.description || ""),
    scheduledAt: toIsoTimestamp(row.scheduled_at),
    status: row.status as LiveSession["status"],
    mediaUrl: row.media_url ? String(row.media_url) : undefined,
    postId: row.post_id ? String(row.post_id) : undefined,
    location: locationFromRow({
      state: String(row.state),
      district: String(row.district),
      mandal: String(row.mandal ?? ""),
      village: String(row.village ?? ""),
    }),
    reviewedBy: row.reviewed_by ? String(row.reviewed_by) : undefined,
    reviewedAt: row.reviewed_at ? toIsoTimestamp(row.reviewed_at) : undefined,
    reviewNote: row.review_note ? String(row.review_note) : undefined,
    startedAt: row.started_at ? toIsoTimestamp(row.started_at) : undefined,
    endedAt: row.ended_at ? toIsoTimestamp(row.ended_at) : undefined,
    createdAt: toIsoTimestamp(row.created_at),
    hostName: row.host_name ? String(row.host_name) : undefined,
    hostPhone: row.host_phone ? String(row.host_phone) : undefined,
  };
}
