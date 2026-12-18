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
  avatar?: string;
  bio?: string;
  /** WhatsApp-style chat wallpaper/bubble theme */
  chatTheme?: string;
  chatPeopleScope?: "village" | "mandal" | "district";
  chatMessagePrivacy?: "everyone" | "contacts" | "nobody";
  chatReadReceipts?: boolean;
  chatShowAbout?: boolean;
  chatShowPhoto?: boolean;
  /** Incoming video-call ringtone id */
  chatRingtone?: string;
  location: Location;
  language: Locale;
  verified: boolean;
  /** 0–100; ≥70 usually unlocks verified badge */
  trustScore?: number;
  verifiedLocked?: boolean;
  role: "citizen" | "reporter" | "admin" | "super_admin" | "politician" | string;
  requestedRole?: "citizen" | "reporter" | "politician" | null;
  roleStatus?: "none" | "pending" | "approved" | "rejected" | string;
  onboardingDone?: boolean;
  /** Private tour / sample pack is loaded for this user */
  sampleDataActive?: boolean;
  /** User removed sample pack; auto-seed will not run again */
  sampleDataCleared?: boolean;
  /** App chrome look — stored per account */
  appearance?: string;
  colorScheme?: "light" | "dark" | string;
  joinedCircleIds: string[];
  createdAt: string;
  lastLat?: number | null;
  lastLng?: number | null;
  lastLocationLabel?: string | null;
  lastLoginAt?: string | null;
  upiVpa?: string | null;
  upiName?: string | null;
}

export interface ActionLocation {
  label: string;
  lat?: number | null;
  lng?: number | null;
  userName?: string;
  createdAt?: string;
}

export interface Post {
  id: string;
  authorId: string;
  circleId?: string;
  type: string;
  title: string;
  body: string;
  mediaUrl?: string;
  mediaUrls?: string[];
  location: Location;
  language: Locale;
  likes: string[];
  comments: {
    id: string;
    authorId: string;
    body: string;
    createdAt: string;
    author?: { name?: string } | null;
  }[];
  reportCount: number;
  verifiedLocal: boolean;
  createdAt: string;
  author?: Partial<User> | null;
  likeCount?: number;
  commentCount?: number;
  viewCount?: number;
  likedByMe?: boolean;
  likedFrom?: ActionLocation | null;
  recentAppreciations?: ActionLocation[];
  reportedByMe?: boolean;
  reportedFrom?: ActionLocation | null;
  /** Mixed feed: regular post or local Jobs / Events / Civic / Live / Alerts / Classifieds */
  sourceModule?: "post" | "job" | "event" | "civic" | "live" | "alert" | "classified";
  href?: string;
  venue?: string;
  startsAt?: string;
  salary?: string;
  civicStatus?: string;
  category?: string;
  /** Live post is currently on air (no media yet) */
  isOnAir?: boolean;
  myJoinStatus?: "pending" | "approved" | "rejected" | "cancelled" | null;
  joinPendingCount?: number;
  approvedJoiners?: { id: string; name: string }[];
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

export interface Circle {
  id: string;
  name: string;
  description: string;
  category: string;
  memberCount: number;
  verified: boolean;
  region: string;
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
  status?: "pending" | "approved" | "rejected";
  createdAt: string;
  posterName?: string;
  posterPhone?: string;
}

export interface EventItem {
  id: string;
  title: string;
  description: string;
  location: Location;
  venue: string;
  startsAt: string;
  mediaUrl?: string;
  mediaUrls?: string[];
  createdAt: string;
}

export interface CivicReport {
  id: string;
  category: string;
  title: string;
  description: string;
  mediaUrl?: string;
  mediaUrls?: string[];
  location: Location;
  status: string;
  createdAt: string;
}

export interface ChatPerson {
  id: string;
  name: string;
  avatar?: string;
  bio?: string;
  verified?: boolean;
  role?: string;
  location?: Location;
}

export interface ChatRequest {
  id: string;
  fromUserId: string;
  toUserId: string;
  note?: string;
  status: "pending" | "accepted" | "rejected";
  createdAt: string;
  fromUser?: ChatPerson;
  toUser?: ChatPerson;
}

type ChatReceiptStatus = "sent" | "delivered" | "read";

export interface ChatMessage {
  id: string;
  conversationId: string;
  body: string;
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentKind?: "image" | "video" | "file" | "call";
  attachmentMime?: string;
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  createdAt: string;
  /** Soft-deleted for all members (WhatsApp-style) */
  deletedForEveryone?: boolean;
  /** Photo/video can be opened only once by recipients */
  viewOnce?: boolean;
  /** Recipient already opened, or sender sees peer opened */
  viewOnceOpened?: boolean;
  /** Own messages only: ✓ sent, ✓✓ delivered, ✓✓ read */
  status?: ChatReceiptStatus;
}

export interface ChatConversation {
  id: string;
  type: "direct" | "group";
  title: string;
  createdBy?: string | null;
  createdAt: string;
  updatedAt: string;
  members: ChatPerson[];
  unreadCount: number;
  lastMessage?: {
    id: string;
    body: string;
    senderId: string;
    senderName: string;
    createdAt: string;
  } | null;
}
