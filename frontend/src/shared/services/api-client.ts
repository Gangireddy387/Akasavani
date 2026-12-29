import { apiBaseUrl } from "@/shared/utils/apiBase";
import type {
  ActionLocation,
  AdCtaKind,
  LocalAd,
  ChatConversation,
  ChatMessage,
  ChatPerson,
  ChatRequest,
  Circle,
  CivicReport,
  CivicReportUpdate,
  EventItem,
  Job,
  LiveJoinRequest,
  LiveSession,
  Post,
  PressDetails,
  User,
} from "@/shared/types/models";

export type {
  ActionLocation,
  AdCtaKind,
  LocalAd,
  ChatConversation,
  ChatMessage,
  ChatPerson,
  ChatRequest,
  Circle,
  CivicReport,
  CivicReportUpdate,
  EventItem,
  Job,
  LiveJoinRequest,
  LiveSession,
  Post,
  User,
} from "@/shared/types/models";

export type ClientLocation = {
  lat?: number;
  lng?: number;
  label?: string;
};

export type NotificationItem = {
  id: string;
  title: string;
  body: string;
  href?: string;
  kind: string;
  readAt: string | null;
  createdAt: string;
};

export type LocalWeather = {
  place: { name: string; state: string; lat: number; lon: number };
  current: {
    tempC: number;
    feelsLikeC: number;
    humidity: number;
    windKmh: number;
    precipitationMm: number;
    code: number;
    time: string;
  };
  daily: { date: string; code: number; maxC: number; minC: number; rainChance: number | null }[];
};

export type MandiPrice = {
  market: string;
  district: string;
  commodity: string;
  variety: string;
  minPrice: number;
  maxPrice: number;
  modalPrice: number;
  arrivalDate: string;
};

export type OwnAd = LocalAd & {
  advertiserId: string;
  advertiserName: string | null;
  state: string;
  days: number;
  amountPaise: number;
  paymentRef: string | null;
  status: "awaiting_payment" | "pending_review" | "active" | "rejected" | "cancelled";
  running: boolean;
  reviewNote: string | null;
  startsAt: string | null;
  endsAt: string | null;
  impressions: number;
  clicks: number;
  createdAt: string;
};

export type AdSettings = {
  pricePerDayPaise: number;
  upiVpa: string;
  upiName: string;
  upiQrUrl: string;
};

export type AdPlans = {
  plans: { days: number; amountPaise: number }[];
  pricePerDayPaise: number;
  upiVpa: string;
  upiName: string;
  upiQrUrl: string;
};

export type PayoutSettings = {
  storyPaise: number;
  viewsBonusThreshold: number;
  viewsBonusPaise: number;
  minPayoutPaise: number;
  updatedAt: string | null;
};

export type ReporterEarning = {
  id: string;
  reporterId: string;
  postId: string | null;
  kind: "story" | "views_bonus";
  amountPaise: number;
  status: "pending" | "approved" | "rejected" | "paid";
  district: string;
  postTitle: string;
  note: string | null;
  reviewedAt: string | null;
  payoutId: string | null;
  createdAt: string;
  viewCount: number | null;
  postHidden: boolean | null;
};

export type StoryForReview = ReporterEarning & {
  reporterName: string;
  trustScore: number | null;
  postType: string | null;
  postBody: string;
  postDeleted: boolean;
};

export type ReporterPayout = {
  id: string;
  reporterId: string;
  reporterName: string | null;
  amountPaise: number;
  upiVpa: string | null;
  reference: string;
  note: string | null;
  paidAt: string;
};

export type PayableReporter = {
  reporterId: string;
  name: string;
  district: string;
  upiVpa: string | null;
  upiName: string | null;
  amountPaise: number;
  items: number;
  oldest: string | null;
};

type EarningTotal = { paise: number; count: number };

export type MyEarnings = {
  isReporter: boolean;
  hasUpi: boolean;
  settings: PayoutSettings;
  totals: { pending: EarningTotal; approved: EarningTotal; paid: EarningTotal; rejected: EarningTotal };
  earnings: ReporterEarning[];
  payouts: ReporterPayout[];
};

type RetentionPoint = { eligible: number; returned?: number; rate: number | null };

export type AnalyticsSummary = {
  days: number;
  active: {
    dau: number;
    wau: number;
    mau: number;
    dauMembers: number;
    wauMembers: number;
    mauMembers: number;
  };
  daily: Array<{ day: string; visitors: number; members: number; signups: number; posts: number }>;
  funnel: {
    landing: number;
    guestBrowse: number;
    signupStarted: number;
    registered: number;
    approved: number;
    accountsRegistered?: number;
    accountsApproved?: number;
    pendingNow: number;
    avgApprovalMinutes: number | null;
  };
  retention: { d1: RetentionPoint; d7: RetentionPoint; d30: RetentionPoint };
  visitors?: number;
  events?: number;
  districtVisitors?: number;
  platforms: Array<{ platform: string; visitors: number }>;
  topEvents: Array<{ name: string; count: number }>;
  districts: Array<{ district: string; visitors: number }>;
  shares?: {
    clicks: number;
    visits: number;
    clickPeople: number;
    visitPeople: number;
  };
};

export const REFRESH_TOKEN_STORAGE_KEY = "akasavani_refresh";
const REFRESH_HEADER = "X-Akasavani-Refresh";

type ApiAuthBridge = {
  getAccessToken: () => string | null;
  getRefreshToken: () => string | null;
  onTokensRefreshed: (access: string, refresh: string) => void;
  onSessionExpired: () => void;
  onAccountRemoved: () => void;
};

export const ACCOUNT_REMOVED_CODE = "ACCOUNT_REMOVED";

function responseCode(data: unknown) {
  if (!data || typeof data !== "object") return "";
  const code = (data as { code?: unknown }).code;
  return typeof code === "string" ? code : "";
}

function apiError(data: unknown, fallback = "Request failed", status?: number) {
  const err = new Error(errorMessage(data, fallback)) as Error & { code?: string; status?: number };
  const code = responseCode(data);
  if (code) err.code = code;
  if (status) err.status = status;
  return err;
}

function noteAccountRemoved(data: unknown) {
  if (responseCode(data) === ACCOUNT_REMOVED_CODE) authBridge?.onAccountRemoved();
}

let authBridge: ApiAuthBridge | null = null;
let refreshInFlight: Promise<boolean> | null = null;

/** Called from AuthProvider — enables single 401 → refresh → retry. */
export function bindApiAuth(handlers: ApiAuthBridge | null) {
  authBridge = handlers;
}

function authHeaders(token?: string | null): HeadersInit {
  const headers: HeadersInit = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function refreshAccessToken(): Promise<boolean> {
  if (!authBridge) return false;
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const refreshToken = authBridge?.getRefreshToken();
    try {
      const res = await fetch(`${apiBaseUrl()}/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: {
          ...authHeaders(),
          [REFRESH_HEADER]: "1",
        },
        body: JSON.stringify(refreshToken ? { refreshToken } : {}),
      });
      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        refreshToken?: string;
        error?: string;
        code?: string;
      };
      if (!res.ok || !data.token) {
        if (data.code === ACCOUNT_REMOVED_CODE) authBridge?.onAccountRemoved();
        else authBridge?.onSessionExpired();
        return false;
      }
      authBridge?.onTokensRefreshed(data.token, data.refreshToken || "");
      return true;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

function errorMessage(data: unknown, fallback = "Request failed"): string {
  if (!data || typeof data !== "object") return fallback;
  const err = (data as { error?: unknown; message?: unknown }).error;
  const msg = (data as { message?: unknown }).message;
  if (typeof err === "string") return err;
  if (typeof msg === "string") return msg;
  if (err && typeof err === "object") {
    const flat = err as {
      formErrors?: string[];
      fieldErrors?: Record<string, string[] | undefined>;
    };
    const fields = Object.entries(flat.fieldErrors || {})
      .flatMap(([key, vals]) => (vals || []).map((v) => `${key}: ${v}`));
    const parts = [...(flat.formErrors || []), ...fields].filter(Boolean);
    if (parts.length) return parts.join(" · ");
  }
  return fallback;
}

type RequestOptions = RequestInit & { token?: string | null; _authRetry?: boolean };

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { token, _authRetry, ...fetchOpts } = options;
  const headers = {
    ...authHeaders(token),
    ...((fetchOpts.headers as Record<string, string> | undefined) ?? {}),
  };
  let res: Response;
  try {
    res = await fetch(`${apiBaseUrl()}${path}`, {
      ...fetchOpts,
      credentials: "include",
      headers,
    });
  } catch {
    throw new Error("Cannot reach the Akasavani server. Check that the API is running.");
  }
  const raw = await res.text();
  let data: unknown = {};
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      if (res.ok) {
        throw new Error("Could not read the server response. Refresh and try again.");
      }
    }
  }
  if (
    res.status === 401 &&
    token &&
    !_authRetry &&
    !path.startsWith("/auth/refresh")
  ) {
    const ok = await refreshAccessToken();
    if (ok) {
      const nextToken = authBridge?.getAccessToken() ?? token;
      return request<T>(path, { ...options, token: nextToken, _authRetry: true });
    }
  }
  if (!res.ok) {
    noteAccountRemoved(data);
    throw apiError(data, undefined, res.status);
  }
  return data as T;
}

/** Like request(), for file uploads and downloads: retries once after a token refresh. */
async function fetchFile(path: string, token: string, init: RequestInit = {}) {
  const send = (access: string) =>
    fetch(`${apiBaseUrl()}${path}`, {
      ...init,
      credentials: "include",
      headers: { Authorization: `Bearer ${access}` },
    });
  let res = await send(token);
  if (res.status === 401 && (await refreshAccessToken())) {
    res = await send(authBridge?.getAccessToken() ?? token);
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    noteAccountRemoved(data);
    throw apiError(data);
  }
  return res;
}

/** Central HTTP client — used by every feature module */
export const api = {
  radioSearch: (token: string, q: string) =>
    request<{
      hits: Array<{
        id: string;
        title: string;
        subtitle: string;
        type: string;
        url: string;
        placeId?: string;
        country?: string;
      }>;
    }>(`/radio/search?q=${encodeURIComponent(q)}`, {
      headers: authHeaders(token),
    }),


  refresh: (refreshToken?: string) =>
    request<{ token: string; refreshToken: string }>("/auth/refresh", {
      method: "POST",
      headers: { ...authHeaders(), [REFRESH_HEADER]: "1" },
      body: JSON.stringify(refreshToken ? { refreshToken } : {}),
    }),

  logout: (token: string, refreshToken?: string | null) =>
    request<{ ok: boolean }>("/auth/logout", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ refreshToken: refreshToken || undefined }),
    }),

  deleteAccount: (token: string, password: string) =>
    request<{ ok: boolean }>("/auth/me", {
      method: "DELETE",
      headers: authHeaders(token),
      body: JSON.stringify({ password, confirm: "DELETE" }),
    }),

  login: (email: string, password: string, location?: ClientLocation | null) =>
    request<{ token: string; refreshToken: string; user: User }>("/auth/login", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ email, password, location: location || undefined }),
    }),

  requestLoginOtp: (email: string) =>
    request<{
      ok: boolean;
      email: string;
      delivered: boolean;
      expiresInSec: number;
      message?: string;
    }>("/auth/otp/request", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ email, purpose: "login" }),
    }),

  verifyLoginOtp: (
    email: string,
    code: string,
    location?: ClientLocation | null,
  ) =>
    request<{ token: string; refreshToken: string; user: User }>("/auth/otp/verify", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        email,
        code,
        purpose: "login",
        location: location || undefined,
      }),
    }),

  checkRegisterOtp: (email: string, code: string) =>
    request<{ ok: boolean; email: string }>("/auth/otp/check", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ email, code, purpose: "register" }),
    }),

  requestRegisterOtp: (email: string) =>
    request<{
      ok: boolean;
      email: string;
      delivered: boolean;
      expiresInSec: number;
      message?: string;
    }>("/auth/otp/request", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ email, purpose: "register" }),
    }),

  register: (payload: Record<string, string>, location?: ClientLocation | null) =>
    request<{ token: string; refreshToken: string; user: User }>("/auth/register", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ ...payload, location: location || undefined }),
    }),

  requestPasswordReset: (email: string) =>
    request<{ ok: boolean; delivered: boolean; message?: string }>("/auth/password/forgot", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ email }),
    }),

  resetPassword: (email: string, code: string, password: string) =>
    request<{ ok: boolean }>("/auth/password/reset", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ email, code, password }),
    }),

  changePassword: (token: string, currentPassword: string, newPassword: string) =>
    request<{ ok: boolean; token: string; refreshToken: string }>("/auth/password/change", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  requestPhoneOtp: (phone: string) =>
    request<{
      ok: boolean;
      delivered: boolean;
      expiresInSec?: number;
      message?: string;
    }>("/auth/phone-otp/request", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ phone }),
    }),

  verifyPhoneOtp: (phone: string, code: string, location?: ClientLocation | null) =>
    request<{ token: string; refreshToken: string; user: User }>("/auth/phone-otp/verify", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        phone,
        code,
        location: location || undefined,
      }),
    }),

  me: (token: string) =>
    request<{ user: User }>("/auth/me", { headers: authHeaders(token) }),

  completeOnboarding: (token: string) =>
    request<{ user: User }>("/auth/me/onboarding-done", {
      method: "POST",
      headers: authHeaders(token),
    }),

  updateProfile: (
    token: string,
    payload: {
      name: string;
      bio?: string;
      avatar?: string;
      phone?: string;
      upiVpa?: string;
      upiName?: string;
      state: string;
      district: string;
      mandal?: string;
      village?: string;
      language?: string;
      appearance?: string;
      colorScheme?: "light" | "dark";
      chatTheme?: string;
      chatPeopleScope?: "village" | "mandal" | "district";
      chatMessagePrivacy?: "everyone" | "contacts" | "nobody";
      chatReadReceipts?: boolean;
      chatShowAbout?: boolean;
      chatShowPhoto?: boolean;
      chatRingtone?: string;
      location?: ClientLocation | null;
    },
  ) =>
    request<{ user: User }>("/auth/me", {
      method: "PATCH",
      headers: authHeaders(token),
      body: JSON.stringify({
        ...payload,
        location: payload.location || undefined,
      }),
    }),

  posts: (token?: string | null, query = "") =>
    request<{ posts: Post[]; nextCursor?: string | null; hasMore?: boolean }>(
      `/posts${query}`,
      { headers: authHeaders(token) },
    ),

  /** Full likes/comments — feed list returns counts only. */
  post: (id: string, token?: string | null) =>
    request<{ post: Post }>(`/posts/${encodeURIComponent(id)}`, {
      headers: authHeaders(token),
    }),

  createPost: (
    token: string,
    body: {
      title: string;
      body: string;
      type?: string;
      language?: string;
      mediaUrl?: string;
      mediaUrls?: string[];
      posterUrl?: string;
      circleId?: string;
    },
  ) =>
    request<{ post: Post; held?: boolean }>("/posts", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    }),

  updatePostMedia: (
    token: string,
    id: string,
    body: { mediaUrl: string; posterUrl?: string; title?: string; body?: string },
  ) =>
    request<{ post: Post }>(`/posts/${id}/media`, {
      method: "PATCH",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    }),

  endLivePost: (token: string, id: string) =>
    request<{ post: Post; message?: string }>(`/posts/${id}/end-live`, {
      method: "POST",
      headers: authHeaders(token),
    }),

  deleteOwnPost: (token: string, id: string) =>
    request<{ ok: boolean; postId: string }>(`/posts/${id}`, {
      method: "DELETE",
      headers: authHeaders(token),
    }),

  requestJoinLive: (token: string, postId: string, note?: string) =>
    request<{ request: LiveJoinRequest; message?: string }>(`/posts/${postId}/join-request`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ note }),
    }),

  liveJoinRequests: (token: string, postId: string) =>
    request<{ requests: LiveJoinRequest[]; isHost: boolean }>(
      `/posts/${postId}/join-requests`,
      { headers: authHeaders(token) },
    ),

  setJoinRequestStatus: (
    token: string,
    postId: string,
    requestId: string,
    status: "approved" | "rejected",
  ) =>
    request<{ request: LiveJoinRequest }>(`/posts/${postId}/join-requests/${requestId}`, {
      method: "PATCH",
      headers: authHeaders(token),
      body: JSON.stringify({ status }),
    }),

  uploadImage: (token: string, dataUrl: string, filename?: string) =>
    request<{ url: string; file: string }>("/uploads", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ dataUrl, filename }),
    }),

  uploadMedia: async (token: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(`${apiBaseUrl()}/uploads/media`, {
      method: "POST",
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(errorMessage(data, "Upload failed"));
    }
    return data as { url: string; file: string; kind: "image" | "video"; mime?: string };
  },

  uploadVoice: async (token: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(`${apiBaseUrl()}/uploads/voice`, {
      method: "POST",
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(errorMessage(data, "Upload failed"));
    }
    return data as { url: string; file: string; kind: "audio" };
  },

  uploadChatFile: async (token: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(`${apiBaseUrl()}/uploads/chat`, {
      method: "POST",
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(errorMessage(data, "Upload failed"));
    }
    return data as {
      url: string;
      absoluteUrl?: string;
      file: string;
      name: string;
      kind: "image" | "video" | "file";
      mime?: string;
      size?: number;
    };
  },

  likePost: (token: string, id: string, location?: ClientLocation | null) =>
    request<{
      likedByMe: boolean;
      likeCount: number;
      likedFrom?: ActionLocation | null;
      recentAppreciations?: ActionLocation[];
    }>(`/posts/${id}/like`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ location: location || undefined }),
    }),

  /** Cheap engagement write — does not re-fetch the post. Deduped server-side. */
  viewPost: (token: string, id: string) =>
    request<{ ok: boolean; counted: boolean; viewCount: number }>(`/posts/${id}/view`, {
      method: "POST",
      headers: authHeaders(token),
    }),

  reportPost: (
    token: string,
    id: string,
    location?: ClientLocation | null,
    reason?: string,
  ) =>
    request<{
      ok: boolean;
      message?: string;
      reportedFrom?: ActionLocation | null;
    }>(`/posts/${id}/report`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ location: location || undefined, reason: reason || undefined }),
    }),

  commentPost: (token: string, id: string, body: string) =>
    request<{
      comment: { id: string; authorId: string; body: string; createdAt: string };
      commentCount?: number;
    }>(`/posts/${id}/comments`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ body }),
    }),

  circles: (token: string | null | undefined, query = "") =>
    request<{ circles: Circle[]; nextCursor?: string | null; hasMore?: boolean }>(
      `/circles${query}`,
      {
        headers: authHeaders(token),
      },
    ),

  circlePosts: (token: string, id: string, query = "") =>
    request<{ posts: Post[]; nextCursor?: string | null; hasMore?: boolean }>(
      `/circles/${id}/posts${query}`,
      {
        headers: authHeaders(token),
      },
    ),

  createCircle: (
    token: string,
    body: {
      name: string;
      description: string;
      category: string;
      region?: string;
    },
  ) =>
    request<{ circle: Circle }>("/circles", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    }),

  joinCircle: (token: string, id: string) =>
    request<{ joined: boolean }>(`/circles/${id}/join`, {
      method: "POST",
      headers: authHeaders(token),
    }),

  chatPeople: (token: string, q = "", query = "") => {
    const params = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query);
    if (q.trim()) params.set("q", q.trim());
    const qs = params.toString();
    return request<{
      people: ChatPerson[];
      nextCursor?: string | null;
      hasMore?: boolean;
    }>(`/chat/people${qs ? `?${qs}` : ""}`, {
      headers: authHeaders(token),
    });
  },

  chatUnread: (token: string) =>
    request<{ unreadCount: number }>("/chat/unread", {
      headers: authHeaders(token),
    }),

  chatConversations: (token: string, query = "") =>
    request<{
      conversations: ChatConversation[];
      nextCursor?: string | null;
      hasMore?: boolean;
    }>(`/chat/conversations${query}`, {
      headers: authHeaders(token),
    }),

  chatConversation: (token: string, conversationId: string) =>
    request<{ conversation: ChatConversation }>(
      `/chat/conversations/${conversationId}`,
      { headers: authHeaders(token) },
    ),

  chatOpenDirect: (token: string, userId: string, note = "") =>
    request<{
      status: "open" | "pending" | "incoming";
      conversation?: ChatConversation;
      request?: ChatRequest;
      requestId?: string;
      message?: string;
    }>("/chat/conversations/direct", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ userId, note }),
    }),

  chatRequests: (token: string) =>
    request<{ requests: ChatRequest[] }>("/chat/requests", {
      headers: authHeaders(token),
    }),

  chatOutgoingRequests: (token: string) =>
    request<{ requests: ChatRequest[] }>("/chat/requests/outgoing", {
      headers: authHeaders(token),
    }),

  chatAcceptRequest: (token: string, id: string) =>
    request<{ conversation: ChatConversation; status: "accepted" }>(
      `/chat/requests/${id}/accept`,
      { method: "POST", headers: authHeaders(token) },
    ),

  chatRejectRequest: (token: string, id: string) =>
    request<{ status: "rejected" }>(`/chat/requests/${id}/reject`, {
      method: "POST",
      headers: authHeaders(token),
    }),

  chatCreateGroup: (token: string, title: string, memberIds: string[]) =>
    request<{ conversation: ChatConversation }>("/chat/conversations/group", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ title, memberIds }),
    }),

  chatRenameGroup: (token: string, conversationId: string, title: string) =>
    request<{ conversation: ChatConversation }>(`/chat/conversations/${conversationId}`, {
      method: "PATCH",
      headers: authHeaders(token),
      body: JSON.stringify({ title }),
    }),

  chatAddGroupMembers: (token: string, conversationId: string, memberIds: string[]) =>
    request<{ conversation: ChatConversation }>(
      `/chat/conversations/${conversationId}/members`,
      {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify({ memberIds }),
      },
    ),

  chatRemoveGroupMember: (token: string, conversationId: string, userId: string) =>
    request<{ ok: boolean; left: boolean; conversation: ChatConversation | null }>(
      `/chat/conversations/${conversationId}/members/${userId}`,
      { method: "DELETE", headers: authHeaders(token) },
    ),

  chatMessages: (token: string, conversationId: string, query = "") =>
    request<{
      messages: ChatMessage[];
      nextCursor?: string | null;
      hasMore?: boolean;
    }>(
      `/chat/conversations/${conversationId}/messages${query}`,
      { headers: authHeaders(token) },
    ),

  chatMarkRead: (token: string, conversationId: string) =>
    request<{ ok: boolean; readAt: string }>(
      `/chat/conversations/${conversationId}/read`,
      { method: "POST", headers: authHeaders(token) },
    ),

  chatClearHistory: (token: string, conversationId: string) =>
    request<{ ok: boolean; conversation: ChatConversation }>(
      `/chat/conversations/${conversationId}/clear`,
      { method: "POST", headers: authHeaders(token) },
    ),

  chatReportMessage: (
    token: string,
    conversationId: string,
    messageId: string,
    reason?: string,
  ) =>
    request<{ ok: boolean; messageId: string }>(
      `/chat/conversations/${conversationId}/messages/${messageId}/report`,
      {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify({ reason: reason || "spam" }),
      },
    ),

  chatDeleteMessage: (
    token: string,
    conversationId: string,
    messageId: string,
    scope: "me" | "everyone",
  ) =>
    request<{ ok: boolean; scope: "me" | "everyone"; messageId: string }>(
      `/chat/conversations/${conversationId}/messages/${messageId}?scope=${scope}`,
      { method: "DELETE", headers: authHeaders(token) },
    ),

  chatSendMessage: (
    token: string,
    conversationId: string,
    body: string,
    attachment?: {
      url: string;
      name?: string;
      kind: "image" | "video" | "file";
      mime?: string;
    },
    viewOnce = false,
  ) =>
    request<{ message: ChatMessage }>(
      `/chat/conversations/${conversationId}/messages`,
      {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify({
          body,
          attachmentUrl: attachment?.url,
          attachmentName: attachment?.name,
          attachmentKind: attachment?.kind,
          attachmentMime: attachment?.mime,
          viewOnce,
        }),
      },
    ),

  chatOpenViewOnce: (token: string, conversationId: string, messageId: string) =>
    request<{
      ok: boolean;
      opened?: boolean;
      attachmentUrl?: string | null;
      attachmentName?: string | null;
      attachmentKind?: string | null;
      attachmentMime?: string | null;
    }>(`/chat/conversations/${conversationId}/messages/${messageId}/view-once`, {
      method: "POST",
      headers: authHeaders(token),
    }),

  jobs: (token: string | null | undefined, query = "") =>
    request<{ jobs: Job[]; nextCursor?: string | null; hasMore?: boolean }>(`/jobs${query}`, {
      headers: authHeaders(token),
    }),

  createJob: (
    token: string,
    body: {
      title: string;
      company: string;
      salary?: string;
      description: string;
      mediaUrl?: string;
      mediaUrls?: string[];
    },
  ) =>
    request<{ job: Job; message?: string }>("/jobs", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    }),

  applyJob: (token: string, jobId: string, note = "") =>
    request<{ ok: boolean; message?: string }>(`/jobs/${jobId}/apply`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ note }),
    }),

  myJobs: (token: string) =>
    request<{ jobs: Job[] }>("/jobs/mine", {
      headers: authHeaders(token),
    }),

  jobApplications: (token: string, jobId: string) =>
    request<{
      applications: Array<{
        id: string;
        userId: string;
        name: string;
        note: string;
        createdAt: string;
      }>;
    }>(`/jobs/${jobId}/applications`, {
      headers: authHeaders(token),
    }),

  localAds: (district: string) =>
    request<{ ads: LocalAd[] }>(`/ads?${new URLSearchParams({ district })}`),

  adEvent: (id: string, event: "impression" | "click") =>
    request<void>(`/ads/${encodeURIComponent(id)}/${event}`, { method: "POST" }),

  adPlans: (token: string) => request<AdPlans>("/ads/plans", { headers: authHeaders(token) }),

  myAds: (token: string) => request<{ ads: OwnAd[] }>("/ads/mine", { headers: authHeaders(token) }),

  createAd: (
    token: string,
    body: {
      businessName: string;
      headline: string;
      body: string;
      imageUrl?: string;
      ctaKind: AdCtaKind;
      ctaValue?: string;
      days: number;
    },
  ) =>
    request<{
      ad: OwnAd;
      payment: { upiVpa: string; upiName: string; upiQrUrl: string; note: string };
    }>("/ads", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    }),

  submitAdPayment: (token: string, id: string, reference: string) =>
    request<{ ad: OwnAd }>(`/ads/${encodeURIComponent(id)}/payment`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ reference }),
    }),

  cancelAd: (token: string, id: string) =>
    request<{ ad: OwnAd }>(`/ads/${encodeURIComponent(id)}/cancel`, {
      method: "POST",
      headers: authHeaders(token),
    }),

  adminAds: (token: string, filter: "review" | "running" | "ended") =>
    request<{ ads: OwnAd[]; settings: AdSettings }>(`/ads/admin/list?filter=${filter}`, {
      headers: authHeaders(token),
    }),

  reviewAd: (token: string, id: string, decision: "approve" | "reject", note?: string) =>
    request<{ ad: OwnAd }>(`/ads/admin/${encodeURIComponent(id)}/review`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ decision, ...(note ? { note } : {}) }),
    }),

  stopAd: (token: string, id: string) =>
    request<{ ad: OwnAd }>(`/ads/admin/${encodeURIComponent(id)}/stop`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({}),
    }),

  updateAdSettings: (
    token: string,
    body: { pricePerDayRupees?: number; upiVpa?: string; upiName?: string },
  ) =>
    request<{ settings: AdSettings }>("/ads/admin/settings", {
      method: "PUT",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    }),

  uploadAdQr: (token: string, dataUrl: string) =>
    request<{ settings: AdSettings }>("/ads/admin/settings/qr", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ dataUrl }),
    }),

  removeAdQr: (token: string) =>
    request<{ settings: AdSettings }>("/ads/admin/settings/qr", {
      method: "DELETE",
      headers: authHeaders(token),
    }),

  myEarnings: (token: string) =>
    request<MyEarnings>("/earnings/me", { headers: authHeaders(token) }),

  storiesForReview: (token: string) =>
    request<{ items: StoryForReview[] }>("/earnings/review", { headers: authHeaders(token) }),

  reviewStory: (token: string, id: string, decision: "approve" | "reject", note?: string) =>
    request<{ earning: ReporterEarning }>(`/earnings/review/${encodeURIComponent(id)}`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ decision, ...(note ? { note } : {}) }),
    }),

  payableReporters: (token: string) =>
    request<{ reporters: PayableReporter[]; payouts: ReporterPayout[]; settings: PayoutSettings }>(
      "/earnings/payable",
      { headers: authHeaders(token) },
    ),

  markPayoutPaid: (
    token: string,
    body: { reporterId: string; expectedPaise: number; reference: string; note?: string },
  ) =>
    request<{ payout: ReporterPayout }>("/earnings/payouts", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    }),

  updatePayoutSettings: (
    token: string,
    body: {
      storyRupees?: number;
      viewsBonusRupees?: number;
      minPayoutRupees?: number;
      viewsBonusThreshold?: number;
    },
  ) =>
    request<{ settings: PayoutSettings }>("/earnings/settings", {
      method: "PUT",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    }),

  localWeather: (
    district: string,
    state?: string,
    near?: { village?: string; mandal?: string },
  ) => {
    const params = new URLSearchParams({ district });
    if (state) params.set("state", state);
    if (near?.village) params.set("village", near.village);
    if (near?.mandal) params.set("mandal", near.mandal);
    return request<{ weather: LocalWeather }>(`/local/weather?${params}`);
  },

  localMandi: (district: string, state?: string) => {
    const params = new URLSearchParams({ district });
    if (state) params.set("state", state);
    return request<{ configured: boolean; scope: "district" | "state"; records: MandiPrice[] }>(
      `/local/mandi?${params}`,
    );
  },

  alerts: (
    token: string | null | undefined,
    opts?: { district?: string; mandal?: string; village?: string; cursor?: string },
  ) => {
    const params = new URLSearchParams();
    if (opts?.district) params.set("district", opts.district);
    if (opts?.mandal) params.set("mandal", opts.mandal);
    if (opts?.village) params.set("village", opts.village);
    if (opts?.cursor) params.set("cursor", opts.cursor);
    const qs = params.toString();
    return request<{
      alerts: unknown[];
      nextCursor?: string | null;
      hasMore?: boolean;
    }>(`/alerts${qs ? `?${qs}` : ""}`, {
      headers: authHeaders(token),
    });
  },

  createAlert: (
    token: string,
    body: {
      title: string;
      body: string;
      kind?: string;
      severity?: string;
      mandal?: string;
      village?: string;
    },
  ) =>
    request<{ alert: unknown }>("/alerts", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    }),

  updateAlert: (
    token: string,
    id: string,
    body: {
      title: string;
      body: string;
      kind?: string;
      severity?: string;
    },
  ) =>
    request<{ alert: unknown }>(`/alerts/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    }),

  deleteAlertItem: (token: string, id: string) =>
    request<{ ok: boolean; id: string }>(`/alerts/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: authHeaders(token),
    }),

  reportAlert: (token: string, id: string, reason: string) =>
    request<{ ok: boolean }>(`/alerts/${encodeURIComponent(id)}/report`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ reason }),
    }),

  classifieds: (
    token: string | null | undefined,
    opts?: { district?: string; q?: string; category?: string; cursor?: string },
  ) => {
    const params = new URLSearchParams();
    if (opts?.district) params.set("district", opts.district);
    if (opts?.q) params.set("q", opts.q);
    if (opts?.category) params.set("category", opts.category);
    if (opts?.cursor) params.set("cursor", opts.cursor);
    const qs = params.toString();
    return request<{
      classifieds: unknown[];
      nextCursor?: string | null;
      hasMore?: boolean;
    }>(`/classifieds${qs ? `?${qs}` : ""}`, {
      headers: authHeaders(token),
    });
  },

  createClassified: (
    token: string,
    body: {
      title: string;
      price?: string;
      category?: string;
      description: string;
      mediaUrl?: string;
      mediaUrls?: string[];
    },
  ) =>
    request<{ classified: unknown }>("/classifieds", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    }),

  classifiedsMine: (token: string) =>
    request<{ classifieds: unknown[] }>("/classifieds/mine", {
      headers: authHeaders(token),
    }),

  classified: (token: string | null | undefined, id: string) =>
    request<{ classified: unknown }>(`/classifieds/${encodeURIComponent(id)}`, {
      headers: authHeaders(token),
    }),

  deleteClassified: (token: string, id: string) =>
    request<{ ok: boolean; id: string }>(`/classifieds/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: authHeaders(token),
    }),

  reportClassified: (token: string, id: string, reason: string) =>
    request<{ ok: boolean }>(`/classifieds/${encodeURIComponent(id)}/report`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ reason }),
    }),

  updateClassified: (
    token: string,
    id: string,
    body: {
      title: string;
      price?: string;
      category?: string;
      description: string;
      mediaUrl?: string;
      mediaUrls?: string[];
    },
  ) =>
    request<{ classified: unknown }>(`/classifieds/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    }),

  notifications: (token: string, query = "") =>
    request<{
      notifications: NotificationItem[];
      unreadCount: number;
      nextCursor?: string | null;
      hasMore?: boolean;
    }>(`/notifications${query}`, { headers: authHeaders(token) }),

  markNotificationRead: (token: string, id: string) =>
    request<{ ok: boolean }>(`/notifications/${id}/read`, {
      method: "POST",
      headers: authHeaders(token),
    }),

  markAllNotificationsRead: (token: string) =>
    request<{ ok: boolean }>("/notifications/read-all", {
      method: "POST",
      headers: authHeaders(token),
    }),

  registerDevicePush: (token: string, deviceToken: string, platform: "android" | "ios" = "android") =>
    request<{ ok: boolean; configured: boolean }>("/notifications/push/device", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ token: deviceToken, platform }),
    }),

  unregisterDevicePush: (token: string, deviceToken: string) =>
    request<{ ok: boolean }>("/notifications/push/device/unregister", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ token: deviceToken }),
    }),

  analyticsSummary: (token: string, days = 30) =>
    request<AnalyticsSummary>(`/analytics/summary?days=${days}`, {
      headers: authHeaders(token),
    }),

  events: (token: string | null | undefined, query = "") =>
    request<{ events: EventItem[]; nextCursor?: string | null; hasMore?: boolean }>(`/events${query}`, {
      headers: authHeaders(token),
    }),

  createEvent: (
    token: string,
    body: {
      title: string;
      description: string;
      venue: string;
      startsAt: string;
      endsAt?: string;
      mediaUrl?: string;
      mediaUrls?: string[];
    },
  ) =>
    request<{ event: EventItem }>("/events", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    }),

  updateEvent: (
    token: string,
    id: string,
    body: {
      title: string;
      description: string;
      venue: string;
      startsAt: string;
      endsAt?: string;
      mediaUrl?: string;
      mediaUrls?: string[];
    },
  ) =>
    request<{ event: EventItem }>(`/events/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    }),

  deleteEvent: (token: string, id: string) =>
    request<{ ok: boolean; id: string }>(`/events/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: authHeaders(token),
    }),

  rsvpEvent: (token: string, id: string, status: "going" | "maybe" | "none") =>
    request<{ event: EventItem }>(`/events/${encodeURIComponent(id)}/rsvp`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ status }),
    }),

  reportEvent: (token: string, id: string, reason: string) =>
    request<{ ok: boolean }>(`/events/${encodeURIComponent(id)}/report`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ reason }),
    }),

  civic: (token: string | null | undefined, query = "") =>
    request<{
      reports: CivicReport[];
      nextCursor?: string | null;
      hasMore?: boolean;
    }>(`/civic${query}`, {
      headers: authHeaders(token),
    }),

  civicMine: (token: string) =>
    request<{ reports: CivicReport[] }>("/civic/mine", {
      headers: authHeaders(token),
    }),

  civicDetail: (token: string | null | undefined, id: string) =>
    request<{ report: CivicReport; updates: CivicReportUpdate[] }>(
      `/civic/${encodeURIComponent(id)}`,
      { headers: authHeaders(token) },
    ),

  createCivic: (
    token: string,
    body: {
      title: string;
      description: string;
      category: string;
      mediaUrl?: string;
      mediaUrls?: string[];
    },
  ) =>
    request<{ report: CivicReport }>("/civic", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    }),

  addCivicUpdate: (
    token: string,
    id: string,
    body: { body: string; mediaUrl?: string; mediaUrls?: string[] },
  ) =>
    request<{
      update: CivicReportUpdate;
      updates: CivicReportUpdate[];
      report: CivicReport;
    }>(`/civic/${encodeURIComponent(id)}/updates`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    }),

  updateCivicStatus: (token: string, id: string, status: string, note?: string) =>
    request<{ report: CivicReport; updates?: CivicReportUpdate[] }>(
      `/civic/${id}/status`,
      {
        method: "PATCH",
        headers: authHeaders(token),
        body: JSON.stringify({ status, ...(note ? { note } : {}) }),
      },
    ),

  adminCivic: (token: string, query = "?status=all") =>
    request<{ reports: CivicReport[]; nextCursor?: string | null; hasMore?: boolean }>(
      `/admin/civic${query}`,
      {
        headers: authHeaders(token),
      },
    ),

  myPress: (token: string) =>
    request<{ press: PressDetails | null }>("/press/me", { token }),

  savePress: (token: string, press: Omit<PressDetails, "hasIdPhoto">) =>
    request<{ press: PressDetails }>("/press/me", {
      token,
      method: "PUT",
      body: JSON.stringify(press),
    }),

  uploadPressIdPhoto: async (token: string, file: File) => {
    const body = new FormData();
    body.append("file", file);
    const res = await fetchFile("/press/me/id-photo", token, { method: "PUT", body });
    return (await res.json()) as { press: PressDetails };
  },

  deletePressIdPhoto: (token: string) =>
    request<{ press: PressDetails | null }>("/press/me/id-photo", { token, method: "DELETE" }),

  adminPressIdPhoto: async (token: string, userId: string) => {
    const res = await fetchFile(
      `/admin/users/${encodeURIComponent(userId)}/press-id-photo`,
      token,
    );
    return res.blob();
  },

  adminUsers: (token: string, query = "") =>
    request<{ users: User[]; nextCursor?: string | null; hasMore?: boolean }>(
      `/admin/users${query}`,
      {
        headers: authHeaders(token),
      },
    ),

  reviewRoleRequest: (
    token: string,
    id: string,
    action: "approve" | "reject",
  ) =>
    request<{ user: User }>(`/admin/users/${id}/role-request`, {
      method: "PATCH",
      headers: authHeaders(token),
      body: JSON.stringify({ action }),
    }),

  reviewAccountApproval: (
    token: string,
    id: string,
    action: "approve" | "reject",
  ) =>
    request<{ user: User }>(`/admin/users/${id}/account-approval`, {
      method: "PATCH",
      headers: authHeaders(token),
      body: JSON.stringify({ action }),
    }),

  createReporter: (
    token: string,
    payload: {
      name: string;
      email: string;
      phone?: string;
      password: string;
      state?: string;
      district?: string;
      mandal?: string;
      village?: string;
      language?: string;
      role?: string;
    },
  ) =>
    request<{ user: User }>("/admin/reporters", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify(payload),
    }),

  setUserRole: (token: string, id: string, role: string) =>
    request<{ user: User }>(`/admin/users/${id}/role`, {
      method: "PATCH",
      headers: authHeaders(token),
      body: JSON.stringify({ role }),
    }),

  recomputeTrust: (token: string, id: string) =>
    request<{
      user: User;
      trust: {
        score: number;
        verified: boolean;
        badge: string;
        parts: Record<string, number>;
      };
    }>(`/admin/users/${id}/trust/recompute`, {
      method: "POST",
      headers: authHeaders(token),
    }),

  setUserVerified: (
    token: string,
    id: string,
    verified: boolean,
    locked = true,
  ) =>
    request<{ user: User }>(`/admin/users/${id}/verified`, {
      method: "PATCH",
      headers: authHeaders(token),
      body: JSON.stringify({ verified, locked }),
    }),

  adminReports: (token: string, query = "") =>
    request<{
      reports: Array<{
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
      }>;
      nextCursor?: string | null;
      hasMore?: boolean;
    }>(`/admin/reports${query}`, { headers: authHeaders(token) }),

  hidePost: (token: string, id: string, hidden = true) =>
    request<{ ok: boolean; postId: string; hidden: boolean; title: string }>(
      `/admin/posts/${id}/hide`,
      {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify({ hidden }),
      },
    ),

  deletePost: (token: string, id: string) =>
    request<{ ok: boolean; postId: string }>(`/admin/posts/${id}`, {
      method: "DELETE",
      headers: authHeaders(token),
    }),

  adminClassifieds: (token: string, query = "?status=pending") =>
    request<{
      classifieds: Array<{
        id: string;
        title: string;
        price?: string;
        category: string;
        description: string;
        status: string;
        posterName?: string;
        location: { district: string; mandal?: string; village?: string };
        createdAt: string;
      }>;
      nextCursor?: string | null;
      hasMore?: boolean;
    }>(`/admin/classifieds${query}`, { headers: authHeaders(token) }),

  adminClassifiedReports: (token: string, query = "") =>
    request<{
      reports: Array<{
        id: string;
        reason: string;
        createdAt: string;
        listingId: string;
        title: string;
        status: string;
        reporterName?: string;
        posterName?: string;
      }>;
      nextCursor?: string | null;
      hasMore?: boolean;
    }>(`/admin/classified-reports${query}`, { headers: authHeaders(token) }),

  setClassifiedStatus: (
    token: string,
    id: string,
    status: "approved" | "rejected" | "pending",
  ) =>
    request<{ classified: { id: string; title: string; status: string } }>(
      `/admin/classifieds/${id}/status`,
      {
        method: "PATCH",
        headers: authHeaders(token),
        body: JSON.stringify({ status }),
      },
    ),

  adminJobs: (token: string, query = "?status=pending") =>
    request<{
      jobs: Array<
        Job & {
          posterName?: string;
          posterPhone?: string;
          status: "pending" | "approved" | "rejected";
        }
      >;
      nextCursor?: string | null;
      hasMore?: boolean;
    }>(`/admin/jobs${query}`, { headers: authHeaders(token) }),

  adminAlerts: (token: string, query = "") =>
    request<{
      alerts: Array<{
        id: string;
        title: string;
        body: string;
        kind: string;
        severity: string;
        hidden: boolean;
        reportCount?: number;
        authorName?: string;
        location: { district: string; mandal?: string; village?: string };
        createdAt: string;
      }>;
      nextCursor?: string | null;
      hasMore?: boolean;
    }>(`/admin/alerts${query}`, { headers: authHeaders(token) }),

  setAlertHidden: (token: string, id: string, hidden: boolean) =>
    request<{ ok: boolean; id: string; hidden: boolean }>(`/admin/alerts/${id}/hidden`, {
      method: "PATCH",
      headers: authHeaders(token),
      body: JSON.stringify({ hidden }),
    }),

  deleteAlert: (token: string, id: string) =>
    request<{ ok: boolean; id: string }>(`/admin/alerts/${id}`, {
      method: "DELETE",
      headers: authHeaders(token),
    }),

  adminEvents: (token: string, query = "") =>
    request<{
      events: Array<{
        id: string;
        title: string;
        description: string;
        venue: string;
        startsAt: string;
        hidden: boolean;
        reportCount?: number;
        goingCount?: number;
        organizerName?: string;
        location: { district: string; mandal?: string; village?: string };
      }>;
      nextCursor?: string | null;
      hasMore?: boolean;
    }>(`/admin/events${query}`, { headers: authHeaders(token) }),

  setEventHidden: (token: string, id: string, hidden: boolean) =>
    request<{ ok: boolean; id: string; hidden: boolean }>(`/admin/events/${id}/hidden`, {
      method: "PATCH",
      headers: authHeaders(token),
      body: JSON.stringify({ hidden }),
    }),

  deleteAdminEvent: (token: string, id: string) =>
    request<{ ok: boolean; id: string }>(`/admin/events/${id}`, {
      method: "DELETE",
      headers: authHeaders(token),
    }),

  adminCircles: (token: string, query = "") =>
    request<{
      circles: Array<{
        id: string;
        name: string;
        description: string;
        category: string;
        memberCount: number;
        verified: boolean;
        hidden: boolean;
        region: string;
        ownerName?: string;
      }>;
      nextCursor?: string | null;
      hasMore?: boolean;
    }>(`/admin/circles${query}`, { headers: authHeaders(token) }),

  patchAdminCircle: (
    token: string,
    id: string,
    next: { verified?: boolean; hidden?: boolean },
  ) =>
    request<{ ok: boolean; id: string; verified: boolean; hidden: boolean }>(
      `/admin/circles/${id}`,
      {
        method: "PATCH",
        headers: authHeaders(token),
        body: JSON.stringify(next),
      },
    ),

  adminChatReports: (token: string, query = "") =>
    request<{
      reports: Array<{
        id: string;
        reason: string;
        messageId: string;
        conversationId: string;
        body: string;
        deleted: boolean;
        reporterName?: string;
        senderName?: string;
        createdAt: string;
      }>;
      nextCursor?: string | null;
      hasMore?: boolean;
    }>(`/admin/chat-reports${query}`, { headers: authHeaders(token) }),

  hideChatReport: (token: string, id: string) =>
    request<{ ok: boolean; messageId: string }>(`/admin/chat-reports/${id}/hide`, {
      method: "POST",
      headers: authHeaders(token),
    }),

  setUserBanned: (token: string, id: string, banned: boolean, reason?: string) =>
    request<{ user: User }>(`/admin/users/${id}/ban`, {
      method: "PATCH",
      headers: authHeaders(token),
      body: JSON.stringify({ banned, reason }),
    }),

  adminDeleteUser: (token: string, id: string) =>
    request<{ ok: boolean }>(`/admin/users/${id}`, {
      method: "DELETE",
      headers: authHeaders(token),
      body: JSON.stringify({ confirm: "DELETE" }),
    }),

  adminAudit: (token: string, query = "") =>
    request<{
      events: Array<{
        id: string;
        action: string;
        entityType: string;
        entityId: string;
        actorName?: string;
        createdAt: string;
      }>;
      nextCursor?: string | null;
      hasMore?: boolean;
    }>(`/admin/audit${query}`, { headers: authHeaders(token) }),

  setJobStatus: (token: string, id: string, status: "approved" | "rejected" | "pending") =>
    request<{ job: Job }>(`/admin/jobs/${id}/status`, {
      method: "PATCH",
      headers: authHeaders(token),
      body: JSON.stringify({ status }),
    }),

  myLiveSessions: (token: string) =>
    request<{ sessions: LiveSession[] }>("/live/mine", {
      headers: authHeaders(token),
    }),

  createLiveSession: (
    token: string,
    body: {
      kind: "live" | "press_meet";
      title: string;
      description?: string;
      scheduledAt: string;
    },
  ) =>
    request<{ session: LiveSession; message?: string }>("/live", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    }),

  startLiveSession: (token: string, id: string, mediaUrl: string) =>
    request<{ session: LiveSession; postId: string }>(`/live/${id}/start`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ mediaUrl }),
    }),

  endLiveSession: (token: string, id: string) =>
    request<{ session: LiveSession }>(`/live/${id}/end`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({}),
    }),

  adminLiveSessions: (token: string, query = "?status=pending") =>
    request<{
      sessions: LiveSession[];
      nextCursor?: string | null;
      hasMore?: boolean;
    }>(`/admin/live-sessions${query}`, {
      headers: authHeaders(token),
    }),

  setLiveSessionStatus: (
    token: string,
    id: string,
    status: "approved" | "rejected" | "pending",
    reviewNote?: string,
  ) =>
    request<{ session: LiveSession }>(`/admin/live-sessions/${id}/status`, {
      method: "PATCH",
      headers: authHeaders(token),
      body: JSON.stringify({ status, reviewNote }),
    }),

  followUser: (token: string, userId: string) =>
    request<{ ok: boolean; following: boolean; followeeId: string }>(
      `/follows/${encodeURIComponent(userId)}`,
      {
        method: "POST",
        headers: authHeaders(token),
      },
    ),

  unfollowUser: (token: string, userId: string) =>
    request<{ ok: boolean; following: boolean; followeeId: string }>(
      `/follows/${encodeURIComponent(userId)}`,
      {
        method: "DELETE",
        headers: authHeaders(token),
      },
    ),

  blockUser: (token: string, userId: string) =>
    request<{ ok: boolean; blockedId: string }>(`/safety/blocks/${encodeURIComponent(userId)}`, {
      method: "POST",
      headers: authHeaders(token),
    }),

  unblockUser: (token: string, userId: string) =>
    request<{ ok: boolean; blockedId: string }>(`/safety/blocks/${encodeURIComponent(userId)}`, {
      method: "DELETE",
      headers: authHeaders(token),
    }),

  blockedUsers: (token: string) =>
    request<{ users: Array<{ id: string; name: string }> }>("/safety/blocks", {
      headers: authHeaders(token),
    }),

  hiddenPosts: (token: string) =>
    request<{ posts: Array<{ id: string; title: string; body: string; createdAt: string }> }>(
      "/safety/hidden-posts",
      { headers: authHeaders(token) },
    ),

  myAppeals: (token: string) =>
    request<{
      appeals: Array<{
        id: string;
        postId: string;
        title: string;
        body: string;
        status: string;
        createdAt: string;
      }>;
    }>("/safety/appeals/mine", { headers: authHeaders(token) }),

  appealPost: (token: string, postId: string, body: string) =>
    request<{ ok: boolean }>("/safety/appeals", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ postId, body }),
    }),

  adminAppeals: (token: string, query = "") =>
    request<{
      appeals: Array<{
        id: string;
        postId: string;
        title: string;
        body: string;
        authorName: string;
        createdAt: string;
      }>;
      nextCursor?: string | null;
      hasMore?: boolean;
    }>(`/admin/appeals${query}`, { headers: authHeaders(token) }),

  reviewAppeal: (token: string, id: string, action: "accept" | "reject") =>
    request<{ ok: boolean; status: string }>(`/admin/appeals/${id}`, {
      method: "PATCH",
      headers: authHeaders(token),
      body: JSON.stringify({ action }),
    }),
};
