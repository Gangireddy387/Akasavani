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
    createdAt: new Date(String(row.created_at)).toISOString(),
    lastLat: row.last_lat != null ? Number(row.last_lat) : null,
    lastLng: row.last_lng != null ? Number(row.last_lng) : null,
    lastLocationLabel: row.last_location_label ? String(row.last_location_label) : null,
    lastLoginAt: row.last_login_at
      ? new Date(String(row.last_login_at)).toISOString()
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
    createdAt: new Date(String(row.created_at)).toISOString(),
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
      ? new Date(String(row.reviewed_at)).toISOString()
      : undefined,
    createdAt: new Date(String(row.created_at)).toISOString(),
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
    startsAt: new Date(String(row.starts_at)).toISOString(),
    endsAt: row.ends_at ? new Date(String(row.ends_at)).toISOString() : undefined,
    mediaUrl: mediaUrls[0],
    mediaUrls: mediaUrls.length ? mediaUrls : undefined,
    location: locationFromRow({
      state: String(row.state),
      district: String(row.district),
      mandal: String(row.mandal ?? ""),
      village: String(row.village ?? ""),
    }),
    organizerId: String(row.organizer_id),
    createdAt: new Date(String(row.created_at)).toISOString(),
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
    createdAt: new Date(String(row.created_at)).toISOString(),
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
    scheduledAt: new Date(String(row.scheduled_at)).toISOString(),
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
    reviewedAt: row.reviewed_at ? new Date(String(row.reviewed_at)).toISOString() : undefined,
    reviewNote: row.review_note ? String(row.review_note) : undefined,
    startedAt: row.started_at ? new Date(String(row.started_at)).toISOString() : undefined,
    endedAt: row.ended_at ? new Date(String(row.ended_at)).toISOString() : undefined,
    createdAt: new Date(String(row.created_at)).toISOString(),
    hostName: row.host_name ? String(row.host_name) : undefined,
    hostPhone: row.host_phone ? String(row.host_phone) : undefined,
  };
}
