"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { PostCard } from "../components/PostCard";
import { api, type LiveJoinRequest, type LiveSession, type Post } from "@/shared/services/api-client";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { getDeviceLocation } from "@/shared/utils/geolocation";
import {
  canInstantLive,
  canPublishFeed,
  canScheduleBroadcast,
  isPolitician,
} from "@/shared/utils/roles";
import {
  Banner,
  Button,
  EmptyState,
  ImageUploadField,
  Select,
  Skeleton,
  TextArea,
  TextField,
} from "@/shared/components/ui";
import {
  readFeedContentPrefs,
  type FeedContentPrefs,
} from "@/shared/feed/preferences";
import { getRealtime } from "@/shared/realtime/socket";
import { startLivePublisher, startLiveRoom } from "@/shared/realtime/liveWebRtc";
import { resolveMediaUrl } from "@/shared/utils/mediaUrl";

/** Start background page fetch when this many slides remain (incl. current). */
const FEED_PREFETCH_REMAINING = 8;

const postTypes = [
  { value: "news", label: "News" },
  { value: "incident", label: "Incident" },
  { value: "general", label: "General" },
  { value: "civic", label: "Civic" },
];

type Scope = "district" | "mandal" | "all";
type ComposeMode = "update" | "photo" | "video" | "live" | "press_meet";

const FEED_SCOPE_KEY = "akasavani_feed_scope";
const LIVE_MAX_MS = 10 * 60_000;

function readFeedScope(): Scope {
  if (typeof window === "undefined") return "district";
  const saved = localStorage.getItem(FEED_SCOPE_KEY);
  if (saved === "district" || saved === "mandal" || saved === "all") return saved;
  return "district";
}

function dedupePostsById(posts: Post[]) {
  const seen = new Set<string>();
  const out: Post[] = [];
  for (const post of posts) {
    if (!post?.id || seen.has(post.id)) continue;
    seen.add(post.id);
    out.push(post);
  }
  return out;
}

function filterFeedPosts(posts: Post[], prefs: FeedContentPrefs) {
  return dedupePostsById(posts).filter((post) => {
    const mod = post.sourceModule || "post";
    if (mod === "job") return prefs.jobs;
    if (mod === "event") return prefs.events;
    if (mod === "civic") return prefs.civic;
    // Reporter live / press meet posts (and scheduled live mix-ins)
    if (
      mod === "live" ||
      post.type === "live" ||
      post.type === "press_meet"
    ) {
      return prefs.live !== false;
    }
    return prefs.posts;
  });
}

function toLocalInputValue(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function defaultScheduleLocal() {
  return toLocalInputValue(new Date(Date.now() + 10 * 60 * 1000));
}

function HostGuestTile({ name, stream }: { name: string; stream: MediaStream }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream;
    el.muted = true;
    void el.play().catch(() => undefined);
  }, [stream]);
  return (
    <div className="w2-live-guest-tile">
      <video ref={ref} className="w2-live-guest-video" playsInline autoPlay muted />
      <span className="w2-live-guest-name">{name}</span>
    </div>
  );
}

export default function FeedPage() {
  const { token, user, locale } = useAuth();
  const [posts, setPosts] = useState<Post[]>([]);
  const [contentPrefs, setContentPrefs] = useState<FeedContentPrefs>(readFeedContentPrefs);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [type, setType] = useState("news");
  const [mode, setMode] = useState<ComposeMode>("update");
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState("");
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [photoUploadReset, setPhotoUploadReset] = useState(0);
  const [scope, setScope] = useState<Scope>("district");
  const [composeOpen, setComposeOpen] = useState(false);
  const [liveSheetOpen, setLiveSheetOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const nextCursorRef = useRef<string | null>(null);
  const hasMoreRef = useRef(false);
  /** Bumped on full reload so in-flight prefetch responses are ignored. */
  const feedGenRef = useRef(0);
  const [livePhase, setLivePhase] = useState<
    "idle" | "preview" | "onair" | "ending" | "review"
  >("idle");
  const [liveSeconds, setLiveSeconds] = useState(0);
  const [scheduledAt, setScheduledAt] = useState(defaultScheduleLocal);
  const [mySessions, setMySessions] = useState<LiveSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [onAirPostId, setOnAirPostId] = useState<string | null>(null);
  const [joinRequests, setJoinRequests] = useState<LiveJoinRequest[]>([]);
  const [scheduleStatus, setScheduleStatus] = useState("");
  const [clipPreview, setClipPreview] = useState("");
  const [clipFile, setClipFile] = useState<File | null>(null);
  const onAirPostIdRef = useRef<string | null>(null);
  const hostRtcStopRef = useRef<(() => void) | null>(null);
  const hostRoomStopRef = useRef<(() => void) | null>(null);
  const [guestTiles, setGuestTiles] = useState<
    { socketId: string; name: string; stream: MediaStream }[]
  >([]);
  const feedRef = useRef<HTMLDivElement>(null);
  const [feedIndex, setFeedIndex] = useState(0);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const liveVideoRef = useRef<HTMLVideoElement>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const liveTimerRef = useRef<number | null>(null);

  const visiblePosts = useMemo(
    () => filterFeedPosts(posts, contentPrefs),
    [posts, contentPrefs],
  );

  const placeLine = useMemo(() => {
    if (!user) return "";
    return [user.location.village || user.location.mandal, user.location.district, user.location.state]
      .filter(Boolean)
      .join(", ");
  }, [user]);

  useEffect(() => {
    setScope(readFeedScope());
    setContentPrefs(readFeedContentPrefs());
    function onStorage(e: StorageEvent) {
      if (e.key === FEED_SCOPE_KEY) setScope(readFeedScope());
      if (e.key === "akasavani_feed_content") setContentPrefs(readFeedContentPrefs());
    }
    function onCustom() {
      setScope(readFeedScope());
    }
    function onContent() {
      setContentPrefs(readFeedContentPrefs());
    }
    window.addEventListener("storage", onStorage);
    window.addEventListener("akasavani-feed-scope", onCustom);
    window.addEventListener("akasavani-feed-content", onContent);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("akasavani-feed-scope", onCustom);
      window.removeEventListener("akasavani-feed-content", onContent);
    };
  }, []);

  useEffect(() => {
    return () => {
      stopLiveCapture();
      if (mediaPreview) URL.revokeObjectURL(mediaPreview);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function buildFeedQuery(nextScope: Scope, cursor?: string | null) {
    const query = new URLSearchParams();
    query.set("limit", "20");
    if (nextScope === "district" && user?.location.district) {
      query.set("district", user.location.district);
    }
    if (nextScope === "mandal" && user?.location.mandal) {
      query.set("mandal", user.location.mandal);
      if (user.location.district) query.set("district", user.location.district);
    }
    if (cursor) query.set("cursor", cursor);
    return `?${query}`;
  }

  function setCursorState(cursor: string | null, more: boolean) {
    nextCursorRef.current = cursor;
    hasMoreRef.current = more;
    setNextCursor(cursor);
    setHasMore(more);
  }

  async function load(nextScope = scope) {
    if (!token) {
      setLoading(false);
      return;
    }
    feedGenRef.current += 1;
    const gen = feedGenRef.current;
    loadingMoreRef.current = false;
    setLoadingMore(false);
    setLoading(true);
    setCursorState(null, false);
    try {
      const data = await api.posts(token, buildFeedQuery(nextScope));
      if (gen !== feedGenRef.current) return;
      setPosts(dedupePostsById(data.posts));
      setCursorState(
        data.nextCursor || null,
        Boolean(data.hasMore && data.nextCursor),
      );
      setFeedIndex(0);
      scrollFeedToStart();
    } finally {
      if (gen === feedGenRef.current) setLoading(false);
    }
  }

  /**
   * Append the next cursor page.
   * `silent` = background prefetch while swiping (no skeleton slide).
   */
  async function loadMore(opts?: { silent?: boolean }) {
    const cursor = nextCursorRef.current;
    if (!token || !cursor || !hasMoreRef.current || loadingMoreRef.current) return;
    const silent = Boolean(opts?.silent);
    const gen = feedGenRef.current;
    loadingMoreRef.current = true;
    if (!silent) setLoadingMore(true);
    try {
      const data = await api.posts(token, buildFeedQuery(scope, cursor));
      if (gen !== feedGenRef.current) return;
      setPosts((prev) => dedupePostsById([...prev, ...data.posts]));
      setCursorState(
        data.nextCursor || null,
        Boolean(data.hasMore && data.nextCursor),
      );
    } catch (err) {
      if (gen !== feedGenRef.current) return;
      if (!silent) {
        setError(err instanceof Error ? err.message : "Could not load more posts");
      }
    } finally {
      if (gen === feedGenRef.current) {
        loadingMoreRef.current = false;
        if (!silent) setLoadingMore(false);
      }
    }
  }

  useEffect(() => {
    load().catch((err) => {
      setError(err.message);
      setLoading(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, user?.location.district, user?.location.mandal, scope]);

  // Deep link from WhatsApp /share → /app?post=ID
  useEffect(() => {
    if (!token || loading) return;
    const params = new URLSearchParams(window.location.search);
    const postId = params.get("post");
    if (!postId) return;

    let cancelled = false;
    void (async () => {
      let list = posts;
      let idx = list.findIndex((p) => p.id === postId);
      if (idx < 0) {
        try {
          const { post } = await api.post(postId, token);
          if (cancelled) return;
          list = dedupePostsById([post, ...posts]);
          setPosts(list);
          idx = 0;
        } catch {
          return;
        }
      }
      const visibleIdx = filterFeedPosts(list, contentPrefs).findIndex((p) => p.id === postId);
      if (visibleIdx < 0) return;
      setFeedIndex(visibleIdx);
      requestAnimationFrame(() => {
        const el = feedRef.current;
        if (!el) return;
        const horizontal = isHorizontalFeed();
        const size = horizontal ? el.clientWidth : el.clientHeight;
        el.scrollTo({
          left: horizontal ? visibleIdx * size : 0,
          top: horizontal ? 0 : visibleIdx * size,
          behavior: "smooth",
        });
      });
      params.delete("post");
      const next = params.toString();
      window.history.replaceState(
        null,
        "",
        next ? `${window.location.pathname}?${next}` : window.location.pathname,
      );
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, loading]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (composeOpen || liveSheetOpen) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowDown" || e.key === "PageDown" || e.key === "ArrowRight") {
        e.preventDefault();
        goSlide(1);
      } else if (e.key === "ArrowUp" || e.key === "PageUp" || e.key === "ArrowLeft") {
        e.preventDefault();
        goSlide(-1);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [composeOpen, liveSheetOpen, visiblePosts.length]);

  useEffect(() => {
    const el = feedRef.current;
    if (!el) return;
    let wheelLock = 0;
    function onWheel(e: WheelEvent) {
      if (!isHorizontalFeed()) return;
      if (composeOpen || liveSheetOpen) return;
      if (Math.abs(e.deltaY) < 8 && Math.abs(e.deltaX) < 8) return;
      e.preventDefault();
      const now = Date.now();
      if (now - wheelLock < 420) return;
      wheelLock = now;
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      goSlide(delta > 0 ? 1 : -1);
    }
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [composeOpen, liveSheetOpen, visiblePosts.length]);

  useEffect(() => {
    const el = feedRef.current;
    if (!el) return;
    function syncFeedIndex() {
      const feed = feedRef.current;
      if (!feed) return;
      const total = Math.max(1, visiblePosts.length);
      const horizontal = isHorizontalFeed();
      const size = horizontal ? feed.clientWidth : feed.clientHeight;
      const offset = horizontal ? feed.scrollLeft : feed.scrollTop;
      if (size <= 0) {
        setFeedIndex(0);
        return;
      }
      const next = Math.min(total - 1, Math.max(0, Math.round(offset / size)));
      setFeedIndex(next);
    }
    syncFeedIndex();
    el.addEventListener("scroll", syncFeedIndex, { passive: true });
    window.addEventListener("resize", syncFeedIndex);
    return () => {
      el.removeEventListener("scroll", syncFeedIndex);
      window.removeEventListener("resize", syncFeedIndex);
    };
  }, [visiblePosts.length]);

  useEffect(() => {
    setFeedIndex((prev) => {
      if (!visiblePosts.length) return 0;
      return Math.min(prev, visiblePosts.length - 1);
    });
  }, [visiblePosts.length]);

  // Prefetch next feed page in the background while the user is still swiping
  useEffect(() => {
    if (loading || !hasMoreRef.current || !nextCursorRef.current) return;
    if (visiblePosts.length === 0) return;
    const remaining = visiblePosts.length - 1 - feedIndex;
    if (remaining > FEED_PREFETCH_REMAINING) return;
    // In-flight silent prefetch: surface skeleton only when user hits the end
    if (loadingMoreRef.current) {
      if (remaining <= 1) setLoadingMore(true);
      return;
    }
    // Keep UI quiet until the user is on/near the last card
    void loadMore({ silent: remaining > 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedIndex, visiblePosts.length, hasMore, loading]);

  // Warm the next card's media so the swipe feels instant
  useEffect(() => {
    const upcoming = visiblePosts.slice(feedIndex + 1, feedIndex + 3);
    for (const post of upcoming) {
      const urls = post.mediaUrls?.length
        ? post.mediaUrls
        : post.mediaUrl
          ? [post.mediaUrl]
          : [];
      for (const url of urls.slice(0, 2)) {
        const src = resolveMediaUrl(url);
        if (!src || src.startsWith("blob:") || src.startsWith("data:")) continue;
        if (/\.(mp4|webm|ogg|mov)(\?|$)/i.test(src)) continue;
        const img = new Image();
        img.decoding = "async";
        img.src = src;
      }
    }
  }, [feedIndex, visiblePosts]);

  // Separate view write path — does not re-fetch the post or bust feed cache
  const activePostId = visiblePosts[feedIndex]?.id;
  useEffect(() => {
    if (!token || !activePostId || activePostId.includes(":")) return;
    let cancelled = false;
    const t = window.setTimeout(() => {
      void api
        .viewPost(token, activePostId)
        .then((res) => {
          if (cancelled || res.viewCount == null) return;
          setPosts((prev) =>
            prev.map((p) =>
              p.id === activePostId ? { ...p, viewCount: res.viewCount } : p,
            ),
          );
        })
        .catch(() => undefined);
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [token, activePostId]);

  useEffect(() => {
    function onComposePost() {
      if (!canPublishFeed(user)) return;
      setLiveSheetOpen(false);
      setMode("update");
      setComposeOpen(true);
    }
    function onComposeLive() {
      if (!canInstantLive(user)) return;
      openLiveSheet();
    }
    window.addEventListener("akasavani-compose-post", onComposePost);
    window.addEventListener("akasavani-compose-live", onComposeLive);
    return () => {
      window.removeEventListener("akasavani-compose-post", onComposePost);
      window.removeEventListener("akasavani-compose-live", onComposeLive);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  function isHorizontalFeed() {
    return typeof window !== "undefined" && window.matchMedia("(min-width: 900px)").matches;
  }

  function goSlide(dir: -1 | 1) {
    const el = feedRef.current;
    if (!el) return;
    if (isHorizontalFeed()) {
      el.scrollBy({ left: dir * el.clientWidth, behavior: "smooth" });
      return;
    }
    el.scrollBy({ top: dir * el.clientHeight, behavior: "smooth" });
  }

  function scrollFeedToStart() {
    const el = feedRef.current;
    if (!el) return;
    el.scrollTo({ left: 0, top: 0, behavior: "smooth" });
  }

  const canPost = canPublishFeed(user);
  const politician = isPolitician(user);
  /** Politicians must request Live / Press meet; reporters get instant Live only */
  const needsSchedule = politician;

  /** Reporters use the red ● Live button — not this sheet. Politicians schedule here. */
  const composeModes = useMemo(() => {
    const modes: [ComposeMode, string][] = [
      ["update", "Update"],
      ["photo", "Photo"],
      ["video", "Video"],
    ];
    if (politician) {
      modes.push(["live", "Live"], ["press_meet", "Press meet"]);
    }
    return modes;
  }, [politician]);

  async function loadMySessions() {
    if (!token || !canScheduleBroadcast(user)) return;
    const data = await api.myLiveSessions(token);
    setMySessions(data.sessions);
  }

  useEffect(() => {
    if (!composeOpen || !canScheduleBroadcast(user)) return;
    loadMySessions().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [composeOpen, token, user?.role]);

  useEffect(() => {
    function onLiveStatus(e: Event) {
      const session = (e as CustomEvent<LiveSession>).detail;
      if (!session?.id) return;
      setMySessions((prev) => {
        const next = [session, ...prev.filter((s) => s.id !== session.id)];
        return next.sort((a, b) => +new Date(b.scheduledAt) - +new Date(a.scheduledAt));
      });
      if (session.status === "approved") {
        setScheduleStatus(`${session.kind === "press_meet" ? "Press meet" : "Live"} approved — you can go live near the scheduled time.`);
      }
    }
    function onJoinRequest(e: Event) {
      const request = (e as CustomEvent<LiveJoinRequest>).detail;
      if (!request?.id) return;
      if (onAirPostIdRef.current && request.postId !== onAirPostIdRef.current) return;
      setJoinRequests((prev) => [request, ...prev.filter((r) => r.id !== request.id)]);
    }
    function onJoinUpdated(e: Event) {
      const request = (e as CustomEvent<LiveJoinRequest>).detail;
      if (!request?.id) return;
      setJoinRequests((prev) => prev.map((r) => (r.id === request.id ? request : r)));
      setPosts((prev) =>
        prev.map((p) => {
          if (p.id !== request.postId) return p;
          const joiners = p.approvedJoiners || [];
          const already = joiners.some((j) => j.id === request.requesterId);
          return {
            ...p,
            myJoinStatus:
              user?.id === request.requesterId ? request.status : p.myJoinStatus,
            joinPendingCount:
              request.status === "pending"
                ? p.joinPendingCount
                : Math.max(0, (p.joinPendingCount || 1) - 1),
            approvedJoiners:
              request.status === "approved" && !already
                ? [...joiners, { id: request.requesterId, name: request.requesterName || "Guest" }]
                : joiners,
          };
        }),
      );
    }
    function onLiveStarted(e: Event) {
      const live = (e as CustomEvent<{ postId: string }>).detail;
      if (!live?.postId) return;
      setPosts((prev) =>
        prev.map((p) => (p.id === live.postId ? { ...p, isOnAir: true } : p)),
      );
      scrollFeedToStart();
    }
    function onLiveEnded(e: Event) {
      const live = (e as CustomEvent<{ postId: string }>).detail;
      if (!live?.postId) return;
      setPosts((prev) =>
        prev.map((p) =>
          p.id === live.postId
            ? { ...p, isOnAir: false, joinPendingCount: 0 }
            : p,
        ),
      );
      setJoinRequests((prev) =>
        prev.map((r) =>
          r.postId === live.postId && r.status === "pending"
            ? { ...r, status: "rejected" as const }
            : r,
        ),
      );
    }
    function onPostCreated(e: Event) {
      const post = (e as CustomEvent<Post>).detail;
      if (!post?.id) return;
      setPosts((prev) => dedupePostsById([{ ...post, sourceModule: post.sourceModule || "post" }, ...prev]));
      if (post.type === "live" || post.type === "press_meet") {
        scrollFeedToStart();
      }
    }
    function onPostUpdated(e: Event) {
      const post = (e as CustomEvent<Post>).detail;
      if (!post?.id) return;
      setPosts((prev) => {
        const exists = prev.some((p) => p.id === post.id);
        if (!exists) return dedupePostsById([post, ...prev]);
        return prev.map((p) => (p.id === post.id ? { ...p, ...post } : p));
      });
    }
    function onPostDeleted(e: Event) {
      const detail = (e as CustomEvent<{ postId: string }>).detail;
      if (!detail?.postId) return;
      setPosts((prev) => prev.filter((p) => p.id !== detail.postId));
    }
    function onPostLiked(e: Event) {
      const detail = (
        e as CustomEvent<{
          postId: string;
          userId: string;
          liked: boolean;
          likeCount: number;
          recentAppreciations?: Post["recentAppreciations"];
        }>
      ).detail;
      if (!detail?.postId) return;
      setPosts((prev) =>
        prev.map((p) => {
          if (p.id !== detail.postId) return p;
          const likes = new Set(p.likes || []);
          if (detail.liked) likes.add(detail.userId);
          else likes.delete(detail.userId);
          return {
            ...p,
            likes: [...likes],
            likeCount: detail.likeCount,
            likedByMe:
              String(user?.id) === String(detail.userId) ? detail.liked : p.likedByMe,
            recentAppreciations: detail.recentAppreciations ?? p.recentAppreciations,
          };
        }),
      );
    }
    function onPostCommented(e: Event) {
      const detail = (
        e as CustomEvent<{
          postId: string;
          comment: { id: string; authorId: string; body: string; createdAt: string };
          commentCount: number;
        }>
      ).detail;
      if (!detail?.postId || !detail.comment) return;
      setPosts((prev) =>
        prev.map((p) => {
          if (p.id !== detail.postId) return p;
          const comments = p.comments || [];
          if (comments.some((c) => c.id === detail.comment.id)) {
            return { ...p, commentCount: detail.commentCount };
          }
          return {
            ...p,
            comments: [...comments, detail.comment],
            commentCount: detail.commentCount,
          };
        }),
      );
    }
    function onPostReported(e: Event) {
      const detail = (e as CustomEvent<{ postId: string; reportCount: number }>).detail;
      if (!detail?.postId) return;
      setPosts((prev) =>
        prev.map((p) =>
          p.id === detail.postId ? { ...p, reportCount: detail.reportCount } : p,
        ),
      );
    }
    window.addEventListener("akasavani-live-status", onLiveStatus);
    window.addEventListener("akasavani-live-join-request", onJoinRequest);
    window.addEventListener("akasavani-live-join-updated", onJoinUpdated);
    window.addEventListener("akasavani-live-join-status", onJoinUpdated);
    window.addEventListener("akasavani-live-started", onLiveStarted);
    window.addEventListener("akasavani-live-ended", onLiveEnded);
    window.addEventListener("akasavani-post-created", onPostCreated);
    window.addEventListener("akasavani-post-updated", onPostUpdated);
    window.addEventListener("akasavani-post-deleted", onPostDeleted);
    window.addEventListener("akasavani-post-liked", onPostLiked);
    window.addEventListener("akasavani-post-commented", onPostCommented);
    window.addEventListener("akasavani-post-reported", onPostReported);
    return () => {
      window.removeEventListener("akasavani-live-status", onLiveStatus);
      window.removeEventListener("akasavani-live-join-request", onJoinRequest);
      window.removeEventListener("akasavani-live-join-updated", onJoinUpdated);
      window.removeEventListener("akasavani-live-join-status", onJoinUpdated);
      window.removeEventListener("akasavani-live-started", onLiveStarted);
      window.removeEventListener("akasavani-live-ended", onLiveEnded);
      window.removeEventListener("akasavani-post-created", onPostCreated);
      window.removeEventListener("akasavani-post-updated", onPostUpdated);
      window.removeEventListener("akasavani-post-deleted", onPostDeleted);
      window.removeEventListener("akasavani-post-liked", onPostLiked);
      window.removeEventListener("akasavani-post-commented", onPostCommented);
      window.removeEventListener("akasavani-post-reported", onPostReported);
    };
  }, [user?.id, token]);

  async function loadJoinRequests(postId: string) {
    if (!token) return;
    try {
      const data = await api.liveJoinRequests(token, postId);
      setJoinRequests(data.requests);
    } catch {
      /* ignore */
    }
  }

  async function reviewJoin(requestId: string, status: "approved" | "rejected") {
    if (!token || !onAirPostId) return;
    try {
      const { request } = await api.setJoinRequestStatus(token, onAirPostId, requestId, status);
      setJoinRequests((prev) => prev.map((r) => (r.id === request.id ? request : r)));
      if (status === "approved") {
        setPosts((prev) =>
          prev.map((p) => {
            if (p.id !== onAirPostId) return p;
            const joiners = p.approvedJoiners || [];
            if (joiners.some((j) => j.id === request.requesterId)) return p;
            return {
              ...p,
              approvedJoiners: [
                ...joiners,
                { id: request.requesterId, name: request.requesterName || "Guest" },
              ],
              joinPendingCount: Math.max(0, (p.joinPendingCount || 1) - 1),
            };
          }),
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update join request");
    }
  }

  function clearMediaPreview() {
    if (mediaPreview) URL.revokeObjectURL(mediaPreview);
    setMediaPreview("");
    setMediaFile(null);
    setPhotoUrls([]);
    setPhotoUploadReset((n) => n + 1);
  }

  function stopLiveCapture() {
    if (liveTimerRef.current) {
      window.clearInterval(liveTimerRef.current);
      liveTimerRef.current = null;
    }
    if (hostRtcStopRef.current) {
      hostRtcStopRef.current();
      hostRtcStopRef.current = null;
    }
    if (hostRoomStopRef.current) {
      hostRoomStopRef.current();
      hostRoomStopRef.current = null;
    }
    setGuestTiles([]);
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try {
        recorderRef.current.stop();
      } catch {
        /* ignore */
      }
    }
    recorderRef.current = null;
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
    if (liveVideoRef.current) liveVideoRef.current.srcObject = null;
  }

  function resetCompose() {
    stopLiveCapture();
    clearMediaPreview();
    setTitle("");
    setBody("");
    setType("news");
    setMode("update");
    setLivePhase("idle");
    setLiveSeconds(0);
    setScheduledAt(defaultScheduleLocal());
    setActiveSessionId(null);
    setScheduleStatus("");
    setError("");
  }

  function closeCompose() {
    resetCompose();
    setComposeOpen(false);
  }

  function clearClipPreview() {
    if (clipPreview) URL.revokeObjectURL(clipPreview);
    setClipPreview("");
    setClipFile(null);
  }

  function closeLiveSheet() {
    stopLiveCapture();
    clearMediaPreview();
    clearClipPreview();
    setLivePhase("idle");
    setLiveSeconds(0);
    setActiveSessionId(null);
    setOnAirPostId(null);
    onAirPostIdRef.current = null;
    setJoinRequests([]);
    setTitle("");
    setBody("");
    setError("");
    setLiveSheetOpen(false);
  }

  function openLiveSheet(session?: LiveSession) {
    setComposeOpen(false);
    setError("");
    setLivePhase("idle");
    setLiveSeconds(0);
    setOnAirPostId(null);
    onAirPostIdRef.current = null;
    clearMediaPreview();
    clearClipPreview();
    setJoinRequests([]);
    if (session) {
      setActiveSessionId(session.id);
      setMode(session.kind);
      setTitle(session.title);
      setBody(session.description);
    } else {
      setActiveSessionId(null);
      setMode("live");
      setTitle("");
      setBody("");
    }
    setLiveSheetOpen(true);
  }

  useEffect(() => {
    if (!liveSheetOpen) return;
    void startLivePreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveSheetOpen]);

  function pickMode(next: ComposeMode) {
    stopLiveCapture();
    clearMediaPreview();
    setLivePhase("idle");
    setLiveSeconds(0);
    setActiveSessionId(null);
    setMode(next);
    setError("");
    setScheduleStatus("");
  }

  function beginApprovedSession(session: LiveSession) {
    openLiveSheet(session);
  }

  async function submitScheduleRequest() {
    if (!token) return;
    const kind = mode === "press_meet" ? "press_meet" : "live";
    const when = new Date(scheduledAt);
    if (Number.isNaN(+when)) {
      setError("Pick a valid date and time.");
      return;
    }
    if (+when - Date.now() < 5 * 60 * 1000) {
      setError("Schedule at least 5 minutes ahead for admin approval.");
      return;
    }
    if (title.trim().length < 3) {
      setError("Add a headline for the request.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { session, message } = await api.createLiveSession(token, {
        kind,
        title: title.trim(),
        description: body.trim(),
        scheduledAt: when.toISOString(),
      });
      setMySessions((prev) => [session, ...prev.filter((s) => s.id !== session.id)]);
      setScheduleStatus(message || "Request sent to admin.");
      setTitle("");
      setBody("");
      setScheduledAt(defaultScheduleLocal());
      setMode("update");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send request");
    } finally {
      setBusy(false);
    }
  }

  function onPickFile(file: File | null, kind: "photo" | "video") {
    if (!file) return;
    if (kind === "photo" && !file.type.startsWith("image/")) {
      setError("Choose a photo (PNG, JPEG, or WebP).");
      return;
    }
    if (kind === "video" && !file.type.startsWith("video/")) {
      setError("Choose a video (MP4 or WebM).");
      return;
    }
    if (file.size > 48 * 1024 * 1024) {
      setError("File too large (max 48MB).");
      return;
    }
    clearMediaPreview();
    setMediaFile(file);
    setMediaPreview(URL.createObjectURL(file));
    setError("");
  }

  async function attachLiveStream(stream: MediaStream) {
    mediaStreamRef.current = stream;
    const el = liveVideoRef.current;
    if (!el) return;
    el.srcObject = stream;
    el.muted = true;
    try {
      await el.play();
    } catch {
      /* autoplay can fail until user gesture — Open camera is already a gesture */
    }
  }

  async function startLivePreview() {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser cannot open the camera. Try Chrome or Edge on HTTPS/localhost.");
      setLivePhase("idle");
      return;
    }
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "user" } },
          audio: true,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      }
      await attachLiveStream(stream);
      setLivePhase("preview");
    } catch {
      setError("Allow camera & mic for this site, then tap Open camera again.");
      setLivePhase("idle");
    }
  }

  useEffect(() => {
    if (
      liveSheetOpen &&
      (livePhase === "preview" || livePhase === "onair") &&
      mediaStreamRef.current &&
      liveVideoRef.current &&
      liveVideoRef.current.srcObject !== mediaStreamRef.current
    ) {
      void attachLiveStream(mediaStreamRef.current);
    }
  }, [liveSheetOpen, livePhase]);

  async function goLiveOnFeed() {
    if (!token || !user) return;
    const stream = mediaStreamRef.current;
    if (!stream) {
      setError("Open the camera first.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const headline = title.trim() || `● Live · ${user.name}`;
      const details =
        body.trim() || `Live now from ${placeLine || user.location.district || "the locality"}.`;

      const { post } = await api.createPost(token, {
        title: headline,
        body: details,
        type: mode === "press_meet" ? "press_meet" : "live",
        language: locale,
      });
      const postId = post.id;
      setPosts((prev) => dedupePostsById([post, ...prev.filter((p) => p.id !== postId)]));

      setOnAirPostId(postId);
      onAirPostIdRef.current = postId;
      void loadJoinRequests(postId);

      chunksRef.current = [];
      const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
        ? "video/webm;codecs=vp9,opus"
        : MediaRecorder.isTypeSupported("video/webm")
          ? "video/webm"
          : "";
      const recorder = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);
      recorderRef.current = recorder;
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        void prepareLiveReview(recorder.mimeType || "video/webm");
      };
      recorder.start(500);

      if (hostRtcStopRef.current) {
        hostRtcStopRef.current();
        hostRtcStopRef.current = null;
      }
      // Wait briefly for realtime socket so viewers can receive the camera
      let socket = getRealtime();
      for (let i = 0; i < 20 && !socket?.connected; i += 1) {
        await new Promise((r) => window.setTimeout(r, 150));
        socket = getRealtime();
      }
      if (socket?.connected) {
        hostRtcStopRef.current = startLivePublisher(socket, postId, stream, "host");
        hostRoomStopRef.current = startLiveRoom(socket, postId, {
          onStream: (publisher, remote) => {
            if (publisher.role !== "guest") return;
            setGuestTiles((prev) => {
              const rest = prev.filter((g) => g.socketId !== publisher.socketId);
              return [
                ...rest,
                {
                  socketId: publisher.socketId,
                  name: publisher.name || "Guest",
                  stream: remote,
                },
              ];
            });
          },
          onGone: (socketId) => {
            setGuestTiles((prev) => prev.filter((g) => g.socketId !== socketId));
          },
        });
      } else {
        setError("Live is on the feed, but camera share needs a refresh — stay on this ● Live sheet.");
      }

      setLivePhase("onair");
      setLiveSeconds(0);
      liveTimerRef.current = window.setInterval(() => {
        setLiveSeconds((s) => {
          if (s + 1 >= LIVE_MAX_MS / 1000) {
            void endLiveOnFeed();
            return s + 1;
          }
          return s + 1;
        });
      }, 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not go live on the feed");
    } finally {
      setBusy(false);
    }
  }

  async function markLiveEndedOnServer() {
    if (!token) return;
    const postId = onAirPostIdRef.current;
    if (!postId) return;
    try {
      const { post } = await api.endLivePost(token, postId);
      setPosts((prev) => prev.map((p) => (p.id === post.id ? post : p)));
      setJoinRequests((prev) =>
        prev.map((r) => (r.status === "pending" ? { ...r, status: "rejected" as const } : r)),
      );
      if (activeSessionId) {
        try {
          const { session } = await api.endLiveSession(token, activeSessionId);
          setMySessions((prev) => prev.map((s) => (s.id === session.id ? session : s)));
        } catch {
          /* session end is best-effort */
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not end live for viewers");
    }
  }

  async function prepareLiveReview(mimeType: string) {
    setLivePhase("ending");
    if (hostRtcStopRef.current) {
      hostRtcStopRef.current();
      hostRtcStopRef.current = null;
    }
    if (hostRoomStopRef.current) {
      hostRoomStopRef.current();
      hostRoomStopRef.current = null;
    }
    setGuestTiles([]);
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
    if (liveVideoRef.current) liveVideoRef.current.srcObject = null;

    await markLiveEndedOnServer();

    const blob = new Blob(chunksRef.current, { type: mimeType });
    clearClipPreview();
    if (blob.size > 0) {
      const file = new File([blob], `live-${Date.now()}.webm`, {
        type: blob.type || "video/webm",
      });
      setClipFile(file);
      setClipPreview(URL.createObjectURL(file));
    }
    setLivePhase("review");
    setBusy(false);
  }

  async function shareLiveClip() {
    if (!token) return;
    const postId = onAirPostIdRef.current;
    if (!postId) {
      closeLiveSheet();
      return;
    }
    if (!clipFile) {
      setError("No clip to share. Discard or try going live again.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const uploaded = await api.uploadMedia(token, clipFile);
      if (activeSessionId) {
        try {
          const { session } = await api.startLiveSession(token, activeSessionId, uploaded.url);
          setMySessions((prev) => prev.map((s) => (s.id === session.id ? session : s)));
        } catch {
          /* already ended session — still attach clip to post */
        }
      }
      const { post } = await api.updatePostMedia(token, postId, {
        mediaUrl: uploaded.url,
        title: title.trim() || undefined,
        body: body.trim() || undefined,
      });
      setPosts((prev) => dedupePostsById([post, ...prev.filter((p) => p.id !== post.id)]));
      closeLiveSheet();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not share clip to the feed");
    } finally {
      setBusy(false);
    }
  }

  async function discardLiveClip() {
    if (!token) {
      closeLiveSheet();
      return;
    }
    const postId = onAirPostIdRef.current;
    setBusy(true);
    setError("");
    try {
      if (postId) {
        await api.deleteOwnPost(token, postId);
        setPosts((prev) => prev.filter((p) => p.id !== postId));
      }
      closeLiveSheet();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove the live post");
    } finally {
      setBusy(false);
    }
  }

  function endLiveOnFeed() {
    if (liveTimerRef.current) {
      window.clearInterval(liveTimerRef.current);
      liveTimerRef.current = null;
    }
    setBusy(true);
    setLivePhase("ending");
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    } else {
      void prepareLiveReview("video/webm");
    }
  }

  async function createPost(e: FormEvent) {
    e.preventDefault();
    if (!token || !user) {
      setError("Sign in to post in your locality.");
      return;
    }
    if (!canPost) {
      setError("Only reporters and admins can publish. Ask a super admin.");
      return;
    }

    const isBroadcastMode = mode === "live" || mode === "press_meet";
    if (isBroadcastMode && needsSchedule && !activeSessionId) {
      await submitScheduleRequest();
      return;
    }

    if (mode === "photo" && !photoUrls.length) {
      setError("Add at least one photo.");
      return;
    }
    if (mode === "video" && !mediaFile) {
      setError("Add a video first.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await getDeviceLocation().catch(() => null);
      let mediaUrl: string | undefined;
      let mediaUrls: string[] | undefined;
      if (mode === "photo" && photoUrls.length) {
        mediaUrls = [];
        for (let i = 0; i < photoUrls.length; i++) {
          const uploaded = await api.uploadImage(
            token,
            photoUrls[i],
            `feed-${Date.now()}-${i}`,
          );
          mediaUrls.push(uploaded.url);
        }
        mediaUrl = mediaUrls[0];
      } else if (mediaFile) {
        const uploaded = await api.uploadMedia(token, mediaFile);
        mediaUrl = uploaded.url;
      }

      const postType =
        mode === "press_meet"
          ? "press_meet"
          : mode === "live"
            ? "live"
            : mode === "video"
              ? "video"
              : type;
      const headline =
        title.trim() ||
        (mode === "live"
          ? "Live from the ground"
          : mode === "press_meet"
            ? "Press meet"
            : mode === "video"
              ? "Video report"
              : mode === "photo"
                ? "Photo update"
                : "");
      const details =
        body.trim() ||
        (mode === "live"
          ? "Live update from a local reporter."
          : mode === "press_meet"
            ? "Press meet update."
            : mode === "video"
              ? "Video report from the locality."
              : mode === "photo"
                ? "Photo update from the locality."
                : "");
      if (headline.length < 3 || details.length < 3) {
        setError("Add a headline and a short detail.");
        setBusy(false);
        return;
      }

      const { post } = await api.createPost(token, {
        title: headline,
        body: details,
        type: postType,
        language: locale,
        mediaUrl,
        ...(mediaUrls?.length ? { mediaUrls } : {}),
      });
      setPosts((prev) => dedupePostsById([post, ...prev.filter((p) => p.id !== post.id)]));
      closeCompose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish");
    } finally {
      setBusy(false);
    }
  }

  const feedTotal = visiblePosts.length;
  const feedPosition = feedTotal > 0 ? feedIndex + 1 : 0;

  return (
    <div className="feed-shell">
      {error && !composeOpen && !liveSheetOpen && (
        <div className="feed-shell-error">
          <Banner tone="danger" size="sm" title="Feed">
            <div className="flex flex-wrap items-center gap-2">
              <span>{error}</span>
              <Button type="button" size="sm" variant="ghost" onClick={() => void load()}>
                Retry
              </Button>
            </div>
          </Banner>
        </div>
      )}
      <button
        type="button"
        className="feed-swipe-nav is-prev"
        aria-label="Previous post"
        onClick={() => goSlide(-1)}
        disabled={feedTotal <= 1 || feedIndex <= 0}
      >
        ‹
      </button>
      <div
        ref={feedRef}
        className="swipe-feed"
        tabIndex={0}
        aria-label={`Local news feed — ${feedPosition} out of ${feedTotal || 0}`}
      >
        {visiblePosts.map((post, index) => (
          <div key={post.id} className="swipe-slide">
            <PostCard
              post={post}
              variant="story"
              feedPosition={index + 1}
              feedTotal={feedTotal}
              onChange={(next) =>
                setPosts((prev) => prev.map((p) => (p.id === next.id ? next : p)))
              }
              onDelete={(postId) =>
                setPosts((prev) => prev.filter((p) => p.id !== postId))
              }
            />
          </div>
        ))}
        {loading && !visiblePosts.length && (
          <div className="swipe-slide">
            <div className="w2-empty glass space-y-3 p-[var(--space-panel)]">
              <Skeleton className="h-8 w-2/3" />
              <Skeleton lines={3} />
              <Skeleton className="h-40 w-full" />
            </div>
          </div>
        )}
        {!loading && !visiblePosts.length && (
          <div className="swipe-slide">
            <EmptyState
              className="w2-empty glass"
              title="Nothing in your feed"
              description="No items match your area and feed preferences. Change what you see under Profile → Feed settings."
              action={
                canPost ? (
                  <Button size="sm" variant="primary" onClick={() => setComposeOpen(true)}>
                    Write a post
                  </Button>
                ) : (
                  <p className="meta !mt-0">Reporters publish here — ask super admin for access.</p>
                )
              }
            />
          </div>
        )}
        {loadingMore && (
          <div className="swipe-slide" aria-hidden>
            <div className="w2-empty glass space-y-3 p-[var(--space-panel)]">
              <Skeleton className="h-8 w-1/2" />
              <Skeleton lines={2} />
            </div>
          </div>
        )}
      </div>
      <button
        type="button"
        className="feed-swipe-nav is-next"
        aria-label="Next post"
        onClick={() => {
          if (feedIndex >= feedTotal - 1 && hasMoreRef.current) {
            void loadMore({ silent: false });
            return;
          }
          goSlide(1);
        }}
        disabled={
          feedTotal <= 1 ||
          (feedIndex >= feedTotal - 1 && !hasMore && !loadingMore && !loadingMoreRef.current)
        }
      >
        ›
      </button>

      {liveSheetOpen && canPost && (
        <div className="compose-sheet live-sheet" role="dialog" aria-modal="true" aria-label="Go live">
          <button
            type="button"
            className="compose-backdrop"
            aria-label="Close"
            onClick={() => {
              if (livePhase === "onair" || livePhase === "ending" || livePhase === "review") return;
              closeLiveSheet();
            }}
          />
          <div className="compose-panel glass live-sheet-panel">
            <div className="panel-head">
              <h2 className="section-label">
                {livePhase === "review" ? "Share live clip?" : "● Go live"}
              </h2>
              <button
                type="button"
                className="nav-back"
                onClick={() => {
                  if (livePhase === "onair" || livePhase === "ending" || livePhase === "review")
                    return;
                  closeLiveSheet();
                }}
                disabled={
                  livePhase === "onair" || livePhase === "ending" || livePhase === "review"
                }
              >
                ✕
              </button>
            </div>
            <p className="meta !mt-0">
              {livePhase === "onair"
                ? `On the feed now · ${placeLine || "your district"}`
                : livePhase === "ending"
                  ? "Ending live for viewers…"
                  : livePhase === "review"
                    ? "Live has ended. Share the clip on Local feed, or discard it."
                    : `Goes to Local feed for ${placeLine || "your district"} as soon as you go live.`}
            </p>

            <div className="compose-live mt-3">
              {(livePhase === "preview" ||
                livePhase === "onair" ||
                livePhase === "idle" ||
                livePhase === "ending") && (
                <div className="compose-live-stage">
                  <video
                    ref={liveVideoRef}
                    className="compose-media-preview live-sheet-video is-mirror"
                    muted
                    playsInline
                    autoPlay
                  />
                  {livePhase === "idle" && (
                    <div className="live-sheet-idle-overlay">
                      <p className="meta !text-white">Starting camera…</p>
                    </div>
                  )}
                  {(livePhase === "onair" || livePhase === "ending") && (
                    <span className="compose-live-badge">
                      ● LIVE {String(Math.floor(liveSeconds / 60)).padStart(2, "0")}:
                      {String(liveSeconds % 60).padStart(2, "0")}
                    </span>
                  )}
                  {livePhase === "onair" && guestTiles.length > 0 && (
                    <div className="w2-live-guests is-sheet">
                      {guestTiles.map((g) => (
                        <HostGuestTile key={g.socketId} name={g.name} stream={g.stream} />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {livePhase === "review" && (
                <div className="compose-live-stage">
                  {clipPreview ? (
                    <video
                      className="compose-media-preview live-sheet-video"
                      src={clipPreview}
                      controls
                      playsInline
                    />
                  ) : (
                    <div className="live-sheet-idle-overlay">
                      <p className="meta !text-white">No clip was recorded.</p>
                    </div>
                  )}
                </div>
              )}

              {(livePhase === "preview" || livePhase === "idle" || livePhase === "review") && (
                <TextField
                  size="sm"
                  label="Headline (optional)"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="What’s happening live?"
                />
              )}

              <div className="action-row">
                {livePhase === "idle" && (
                  <Button type="button" size="sm" variant="tonal" onClick={() => void startLivePreview()}>
                    Open camera
                  </Button>
                )}
                {livePhase === "preview" && (
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    disabled={busy}
                    onClick={() => void goLiveOnFeed()}
                  >
                    {busy ? "Going live…" : "Go live on feed"}
                  </Button>
                )}
                {livePhase === "onair" && (
                  <Button type="button" size="sm" variant="tonal" onClick={() => endLiveOnFeed()}>
                    End live
                  </Button>
                )}
                {livePhase === "ending" && (
                  <Button type="button" size="sm" variant="primary" disabled>
                    Ending…
                  </Button>
                )}
                {livePhase === "review" && (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      disabled={busy || !clipFile}
                      onClick={() => void shareLiveClip()}
                    >
                      {busy ? "Sharing…" : "Share on feed"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => void discardLiveClip()}
                    >
                      Discard
                    </Button>
                  </>
                )}
              </div>

              {livePhase === "onair" && (
                <div className="live-join-panel">
                  <p className="meta !mt-2 !mb-0">
                    Join requests
                    {joinRequests.filter((r) => r.status === "pending").length
                      ? ` · ${joinRequests.filter((r) => r.status === "pending").length} pending`
                      : ""}
                  </p>
                  {joinRequests.filter((r) => r.status === "pending").length === 0 ? (
                    <p className="meta !mt-1">No one has asked to join yet.</p>
                  ) : (
                    <div className="live-join-list">
                      {joinRequests
                        .filter((r) => r.status === "pending")
                        .map((r) => (
                          <div key={r.id} className="live-join-row">
                            <p className="live-join-name">{r.requesterName || "Viewer"}</p>
                            <div className="action-row">
                              <Button
                                type="button"
                                size="sm"
                                variant="primary"
                                onClick={() => void reviewJoin(r.id, "approved")}
                              >
                                Approve
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => void reviewJoin(r.id, "rejected")}
                              >
                                Decline
                              </Button>
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
                  {joinRequests.some((r) => r.status === "approved") && (
                    <p className="meta !mt-2">
                      Joined ·{" "}
                      {joinRequests
                        .filter((r) => r.status === "approved")
                        .map((r) => r.requesterName || "Guest")
                        .join(", ")}
                    </p>
                  )}
                </div>
              )}
            </div>

            {error && (
              <Banner tone="danger" size="sm" className="mt-3" title="Live">
                {error}
              </Banner>
            )}
          </div>
        </div>
      )}

      {composeOpen && canPost && (
        <div className="compose-sheet" role="dialog" aria-modal="true">
          <button
            type="button"
            className="compose-backdrop"
            aria-label="Close"
            onClick={closeCompose}
          />
          <form className="compose-panel glass" onSubmit={createPost}>
            <div className="panel-head">
              <div className="min-w-0">
                <h2 className="section-label">{t(locale, "compose")}</h2>
                <p className="meta !mt-1">
                  Posts as {user?.name} · tagged to {placeLine}
                </p>
              </div>
              <button
                type="button"
                className="nav-back"
                aria-label="Close"
                onClick={closeCompose}
              >
                ✕
              </button>
            </div>

            <div className="compose-body">
              <div className="compose-modes" role="tablist" aria-label="Post format">
                {composeModes.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={mode === id}
                    className={`compose-mode ${mode === id ? "is-active" : ""} ${id === "live" || id === "press_meet" ? "is-live" : ""}`}
                    onClick={() => pickMode(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {canScheduleBroadcast(user) && mySessions.length > 0 && (
                <div className="compose-sessions">
                  <p className="meta !mt-0 !mb-1">Your Live &amp; Press meet requests</p>
                  <div className="compose-session-list">
                    {mySessions.slice(0, 5).map((s) => {
                      const canGo =
                        (s.status === "approved" || s.status === "live") &&
                        +new Date(s.scheduledAt) - Date.now() <= 10 * 60 * 1000 &&
                        +new Date(s.scheduledAt) + 3 * 60 * 60 * 1000 >= Date.now();
                      return (
                        <div key={s.id} className="compose-session-row">
                          <div className="min-w-0">
                            <p className="compose-session-title">
                              {s.kind === "press_meet" ? "Press meet" : "Live"} · {s.title}
                            </p>
                            <p className="meta !mt-0">
                              {new Date(s.scheduledAt).toLocaleString()} · {s.status}
                            </p>
                          </div>
                          {canGo && (
                            <Button
                              type="button"
                              size="sm"
                              variant="primary"
                              onClick={() => beginApprovedSession(s)}
                            >
                              Go live
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="ui-stack">
                <TextField
                  label="Headline"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    mode === "live"
                      ? "What’s happening live?"
                      : mode === "video"
                        ? "Video headline"
                        : "What is the update?"
                  }
                  required={mode === "update" || mode === "photo"}
                />
                <TextArea
                  label="Details"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={4}
                  placeholder={
                    mode === "live"
                      ? "Short context for viewers"
                      : mode === "video"
                        ? "What does this video show?"
                        : "What happened nearby?"
                  }
                  required={mode === "update" || mode === "photo"}
                />

                {mode === "update" && (
                  <Select
                    className="min-w-[9rem]"
                    label="Type"
                    options={postTypes}
                    value={type}
                    onChange={(e) => setType(e.target.value)}
                  />
                )}

                {mode === "photo" && (
                  <ImageUploadField
                    label="Photos (up to 6)"
                    maxImages={6}
                    resetKey={photoUploadReset}
                    onFramedUrlsChange={setPhotoUrls}
                    removeLabel="Remove photo"
                  />
                )}

                {mode === "video" && (
                  <div className="compose-media">
                    <input
                      ref={videoInputRef}
                      type="file"
                      accept="video/mp4,video/webm,video/*"
                      capture="environment"
                      className="sr-only"
                      onChange={(e) => onPickFile(e.target.files?.[0] || null, "video")}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="tonal"
                      onClick={() => videoInputRef.current?.click()}
                    >
                      {mediaFile ? "Change video" : "Add or record video"}
                    </Button>
                    {mediaPreview && (
                      <video
                        src={mediaPreview}
                        className="compose-media-preview"
                        controls
                        playsInline
                      />
                    )}
                  </div>
                )}

                {(mode === "live" || mode === "press_meet") && needsSchedule && !activeSessionId && (
                  <div className="compose-live">
                    <TextField
                      type="datetime-local"
                      label="Scheduled start (min. +5 minutes)"
                      value={scheduledAt}
                      onChange={(e) => setScheduledAt(e.target.value)}
                      required
                    />
                    <p className="meta !mt-0">
                      Request goes to admin first. After approval, use <strong>Go live</strong> near
                      the scheduled time.
                    </p>
                  </div>
                )}

                {politician && activeSessionId && (
                  <p className="meta !mt-0">
                    Approved session ready — use <strong>● Live</strong> on the feed to record and
                    publish.
                  </p>
                )}
              </div>

              {scheduleStatus && (
                <Banner tone="success" size="sm" title="Broadcast">
                  {scheduleStatus}
                </Banner>
              )}
              {error && (
                <Banner tone="danger" size="sm" title="Could not publish">
                  {error}
                </Banner>
              )}
            </div>

            <div className="compose-actions">
              <Button type="button" size="sm" variant="ghost" onClick={closeCompose}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={busy}>
                {busy
                  ? "Working…"
                  : (mode === "live" || mode === "press_meet") && needsSchedule && !activeSessionId
                    ? "Send request to admin"
                    : mode === "video"
                      ? "Publish video"
                      : "Publish"}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
