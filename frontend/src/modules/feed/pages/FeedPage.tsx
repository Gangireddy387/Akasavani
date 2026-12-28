"use client";

import "@/styles/05-feed.css";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Megaphone, SlidersHorizontal, X } from "lucide-react";
import { PostCard } from "../components/PostCard";
import { captureCoverFrame } from "../utils/videoFrames";
import { FeedComposeSheet } from "../components/FeedComposeSheet";
import { FeedLiveSheet, type LivePhase } from "../components/FeedLiveSheet";
import { useFeedRealtimeEvents } from "../hooks/useFeedRealtimeEvents";
import { useFeedSwipe } from "../hooks/useFeedSwipe";
import {
  type ComposeMode,
  type FeedMode,
  type FeedScope,
  FEED_MODE_KEY,
  FEED_PREFETCH_REMAINING,
  FEED_SCOPE_KEY,
  LIVE_MAX_MS,
  dedupePostsById,
  defaultScheduleLocal,
  filterFeedPosts,
  isGridFeed,
  isMobileFeed,
  readFeedMode,
  readFeedScope,
} from "../utils/feedHelpers";
import { api, type LiveJoinRequest, type LiveSession, type Post } from "@/shared/services/api-client";
import { useAuth } from "@/shared/providers/AuthProvider";
import { getDeviceLocation } from "@/shared/utils/geolocation";
import {
  canInstantLive,
  canPublishFeed,
  canScheduleBroadcast,
  isPolitician,
} from "@/shared/utils/roles";
import { Banner, Button, EmptyState, SearchField, Skeleton, Toast } from "@/shared/components/ui";
import { MissingDistrictPrompt } from "@/shared/components/MissingDistrictPrompt";
import { promptSignIn } from "@/shared/guest/signInPrompt";
import { t, tf } from "@/shared/i18n/translations";
import {
  readFeedContentPrefs,
  type FeedContentPrefs,
} from "@/shared/feed/preferences";
import { getRealtime } from "@/shared/realtime/socket";
import { startLivePublisher, startLiveRoom } from "@/shared/realtime/liveWebRtc";
import { resolveMediaUrl } from "@/shared/utils/mediaUrl";
import { track } from "@/shared/analytics/analytics";
import type { LocalAd } from "@/shared/types/models";
import { injectSponsored } from "@/shared/ads/sponsored";
import { SponsoredCard } from "@/shared/ads/SponsoredCard";
import { submitErrorMessage } from "@/shared/moderation/moderationError";
import { cameraAccessError, getCameraStream } from "@/shared/utils/camera";

function pickLiveRecorderMime() {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "video/mp4",
    "video/webm;codecs=vp8,opus",
    "video/webm",
    "video/webm;codecs=vp9,opus",
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

function liveClipFile(blob: Blob, mimeType: string) {
  const base = (blob.type || mimeType || "video/webm").split(";")[0].trim().toLowerCase();
  const mp4 = base === "video/mp4" || base === "video/quicktime";
  const type = mp4 ? "video/mp4" : "video/webm";
  return new File([blob], `live-${Date.now()}.${mp4 ? "mp4" : "webm"}`, { type });
}

const VIDEO_EXT_MIME: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
};

export default function FeedPage() {
  const { token, user, locale, place } = useAuth();
  const guest = !user;
  const [posts, setPosts] = useState<Post[]>([]);
  const [contentPrefs, setContentPrefs] = useState<FeedContentPrefs>(readFeedContentPrefs);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [type, setType] = useState("news");
  const [mode, setMode] = useState<ComposeMode>("update");
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [voiceFile, setVoiceFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState("");
  const [videoPoster, setVideoPoster] = useState("");
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [photoUploadReset, setPhotoUploadReset] = useState(0);
  const [scope, setScope] = useState<FeedScope>("district");
  const [browsingAll, setBrowsingAll] = useState(false);
  const [feedMode, setFeedMode] = useState<FeedMode>("forYou");
  const [searchDraft, setSearchDraft] = useState("");
  const [searchQ, setSearchQ] = useState("");
  const searchDraftRef = useRef("");
  const [composeOpen, setComposeOpen] = useState(false);
  const [liveSheetOpen, setLiveSheetOpen] = useState(false);
  const [toolbarHost, setToolbarHost] = useState<HTMLElement | null>(null);
  const [mobileFeed, setMobileFeed] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const nextCursorRef = useRef<string | null>(null);
  const hasMoreRef = useRef(false);
  /** Bumped on full reload so in-flight prefetch responses are ignored. */
  const feedGenRef = useRef(0);
  /** Posts already counted as viewed during this visit (grid layout). */
  const seenPostIdsRef = useRef(new Set<string>());
  const [livePhase, setLivePhase] = useState<LivePhase>("idle");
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
  const videoInputRef = useRef<HTMLInputElement>(null);
  const liveVideoRef = useRef<HTMLVideoElement>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const liveTimerRef = useRef<number | null>(null);

  const [ads, setAds] = useState<LocalAd[]>([]);
  const [heldNotice, setHeldNotice] = useState(false);
  const visiblePosts = useMemo(
    () => injectSponsored(filterFeedPosts(posts, contentPrefs), ads),
    [posts, contentPrefs, ads],
  );
  const postNumbers = useMemo(() => {
    let n = 0;
    return visiblePosts.map((p) => (p.sponsored ? n : ++n));
  }, [visiblePosts]);
  const realPostCount = postNumbers[postNumbers.length - 1] || 0;

  // Stable so memoized cards skip re-render while the feed scrolls
  const handlePostChange = useCallback((next: Post) => {
    setPosts((prev) => prev.map((p) => (p.id === next.id ? next : p)));
  }, []);
  const handlePostDelete = useCallback((postId: string) => {
    setPosts((prev) => prev.filter((p) => p.id !== postId));
  }, []);
  const handleFollowChange = useCallback((authorId: string, following: boolean) => {
    setPosts((prev) =>
      prev.map((p) => (p.authorId === authorId ? { ...p, followedByMe: following } : p)),
    );
  }, []);

  const { feedIndex, setFeedIndex, goSlide, scrollFeedToStart } = useFeedSwipe({
    feedRef,
    composeOpen,
    liveSheetOpen,
    visibleCount: visiblePosts.length,
  });

  const placeLine = useMemo(() => {
    if (!place) return "";
    return [place.village || place.mandal, place.district, place.state]
      .filter(Boolean)
      .join(", ");
  }, [place]);

  useEffect(() => {
    setScope(readFeedScope());
    setFeedMode(readFeedMode());
    setContentPrefs(readFeedContentPrefs());
    function onStorage(e: StorageEvent) {
      if (e.key === FEED_SCOPE_KEY) setScope(readFeedScope());
      if (e.key === FEED_MODE_KEY) setFeedMode(readFeedMode());
      if (e.key === "akasavani_feed_content") setContentPrefs(readFeedContentPrefs());
    }
    function onCustom() {
      setScope(readFeedScope());
    }
    function onMode() {
      setFeedMode(readFeedMode());
    }
    function onContent() {
      setContentPrefs(readFeedContentPrefs());
    }
    window.addEventListener("storage", onStorage);
    window.addEventListener("akasavani-feed-scope", onCustom);
    window.addEventListener("akasavani-feed-mode", onMode);
    window.addEventListener("akasavani-feed-content", onContent);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("akasavani-feed-scope", onCustom);
      window.removeEventListener("akasavani-feed-mode", onMode);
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

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    function syncMobile() {
      setMobileFeed(mq.matches);
      if (!mq.matches) {
        setFilterSheetOpen(false);
      }
    }
    syncMobile();
    mq.addEventListener("change", syncMobile);
    return () => mq.removeEventListener("change", syncMobile);
  }, []);

  useEffect(() => {
    function resolveHost() {
      const host = document.querySelector<HTMLElement>(
        mobileFeed ? ".mobile-topbar .feed-toolbar-slot" : ".app-header .feed-toolbar-slot",
      );
      setToolbarHost(host);
    }
    resolveHost();
    window.addEventListener("resize", resolveHost);
    return () => window.removeEventListener("resize", resolveHost);
  }, [composeOpen, liveSheetOpen, mobileFeed]);

  useEffect(() => {
    if (composeOpen || liveSheetOpen) {
      setFilterSheetOpen(false);
    }
  }, [composeOpen, liveSheetOpen]);

  useEffect(() => {
    if (!filterSheetOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setFilterSheetOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [filterSheetOpen]);

  const districtIsQuiet =
    scope !== "all" && !searchQ.trim() && feedMode !== "following" && Boolean(place?.district);

  /** Session-only: the saved feed scope in Profile stays as it is. */
  function browseAllIndia() {
    setBrowsingAll(true);
    setScope("all");
  }

  function backToMyDistrict() {
    setBrowsingAll(false);
    setScope(readFeedScope());
  }

  function buildFeedQuery(requestedScope: FeedScope, cursor?: string | null, requestedMode = feedMode) {
    // Visitors only get district lists; Following and All India need an account.
    const nextScope = guest && requestedScope === "all" ? "district" : requestedScope;
    const nextMode = guest && requestedMode === "following" ? "forYou" : requestedMode;
    const query = new URLSearchParams();
    query.set("limit", "20");
    query.set("mode", nextMode);
    if (nextScope === "all") {
      query.set("scope", "all");
    }
    if (nextScope === "district" && place?.district) {
      query.set("district", place.district);
    }
    if (nextScope === "mandal" && place?.district) {
      if (place.mandal) query.set("mandal", place.mandal);
      query.set("district", place.district);
    }
    if (cursor) query.set("cursor", cursor);
    if (searchQ.trim()) query.set("q", searchQ.trim());
    return `?${query}`;
  }

  function setCursorState(cursor: string | null, more: boolean) {
    nextCursorRef.current = cursor;
    hasMoreRef.current = more;
    setNextCursor(cursor);
    setHasMore(more);
  }

  async function load(nextScope = scope, nextMode = feedMode) {
    if (!token && !place?.district) {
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
      const data = await api.posts(token, buildFeedQuery(nextScope, null, nextMode));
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
    if ((!token && !place?.district) || !cursor || !hasMoreRef.current || loadingMoreRef.current) {
      return;
    }
    const silent = Boolean(opts?.silent);
    const gen = feedGenRef.current;
    loadingMoreRef.current = true;
    if (!silent) setLoadingMore(true);
    try {
      const data = await api.posts(token, buildFeedQuery(scope, cursor, feedMode));
      if (gen !== feedGenRef.current) return;
      setPosts((prev) => dedupePostsById([...prev, ...data.posts]));
      setCursorState(
        data.nextCursor || null,
        Boolean(data.hasMore && data.nextCursor),
      );
    } catch (err) {
      if (gen !== feedGenRef.current) return;
      if (!silent) {
        setError(err instanceof Error ? err.message : t(locale, "couldNotLoadMorePosts"));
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
  }, [token, place?.district, place?.mandal, scope, searchQ, feedMode]);

  const adDistrict = place?.district || "";
  useEffect(() => {
    if (!adDistrict) return;
    let cancelled = false;
    api
      .localAds(adDistrict)
      .then((res) => !cancelled && setAds(res.ads))
      .catch(() => !cancelled && setAds([]));
    return () => {
      cancelled = true;
    };
  }, [adDistrict]);

  // Deep link from WhatsApp /share → /app?post=ID
  useEffect(() => {
    if (loading) return;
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
      const visibleIdx = injectSponsored(filterFeedPosts(list, contentPrefs), ads).findIndex(
        (p) => p.id === postId,
      );
      if (visibleIdx < 0) return;
      setFeedIndex(visibleIdx);
      requestAnimationFrame(() => {
        const el = feedRef.current;
        if (!el) return;
        if (isGridFeed()) {
          const slide = el.querySelectorAll<HTMLElement>(".swipe-slide")[visibleIdx];
          slide?.scrollIntoView({ behavior: "smooth", block: "nearest" });
          return;
        }
        el.scrollTo({
          left: 0,
          top: visibleIdx * el.clientHeight,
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

  // Prefetch next feed page in the background while the user is still swiping
  useEffect(() => {
    if (isGridFeed()) return;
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

  useEffect(() => {
    const el = feedRef.current;
    if (!el) return;
    function onGridScroll() {
      const feed = feedRef.current;
      if (!feed || !isGridFeed()) return;
      if (loading || !hasMoreRef.current || !nextCursorRef.current) return;
      if (feed.scrollTop + feed.clientHeight >= feed.scrollHeight - 520) {
        void loadMore({ silent: true });
      }
    }
    onGridScroll();
    el.addEventListener("scroll", onGridScroll, { passive: true });
    window.addEventListener("resize", onGridScroll);
    return () => {
      el.removeEventListener("scroll", onGridScroll);
      window.removeEventListener("resize", onGridScroll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, visiblePosts.length, hasMore]);

  // Warm the next card's media so the swipe feels instant
  useEffect(() => {
    const upcoming = visiblePosts.slice(feedIndex + 1, feedIndex + 3);
    for (const post of upcoming) {
      const media = post.mediaUrls?.length
        ? post.mediaUrls
        : post.mediaUrl
          ? [post.mediaUrl]
          : [];
      const urls = post.posterUrl ? [post.posterUrl, ...media] : media;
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
    if (!isMobileFeed()) return;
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
    if (!token || !isGridFeed()) return;
    const root = feedRef.current;
    if (!root) return;
    // Kept in a ref: saving a view updates posts, which re-runs this effect
    const seen = seenPostIdsRef.current;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const postId = (entry.target as HTMLElement).dataset.postId;
          if (!postId || postId.includes(":") || seen.has(postId)) continue;
          seen.add(postId);
          void api
            .viewPost(token, postId)
            .then((res) => {
              if (res.viewCount == null) return;
              setPosts((prev) =>
                prev.map((p) => (p.id === postId ? { ...p, viewCount: res.viewCount } : p)),
              );
            })
            .catch(() => undefined);
        }
      },
      { root, threshold: 0.45 },
    );
    root.querySelectorAll<HTMLElement>("[data-post-id]").forEach((slide) => observer.observe(slide));
    return () => observer.disconnect();
  }, [token, visiblePosts, loading]);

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

  const canPost = canPublishFeed(user);
  const politician = isPolitician(user);
  /** Politicians must request Live / Press meet; reporters get instant Live only */
  const needsSchedule = politician;

  /** Reporters use the red ● Live button — not this sheet. Politicians schedule here. */
  const composeModes = useMemo(() => {
    const modes: [ComposeMode, string][] = [
      ["update", t(locale, "modeUpdate")],
      ["photo", t(locale, "modePhoto")],
      ["video", t(locale, "modeVideo")],
    ];
    if (politician) {
      modes.push(["live", t(locale, "modeLive")], ["press_meet", t(locale, "modePressMeet")]);
    }
    return modes;
  }, [politician, locale]);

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

  useFeedRealtimeEvents({
    userId: user?.id,
    district: scope === "district" ? user?.location.district : null,
    onAirPostIdRef,
    setPosts,
    setJoinRequests,
    setMySessions,
    setScheduleStatus,
    scrollFeedToStart,
  });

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
                { id: request.requesterId, name: request.requesterName || t(locale, "guest") },
              ],
              joinPendingCount: Math.max(0, (p.joinPendingCount || 1) - 1),
            };
          }),
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotUpdateJoin"));
    }
  }

  /** A missing cover never blocks publishing; the feed falls back to the first frame. */
  async function uploadPoster(dataUrl: string | null) {
    if (!token || !dataUrl) return undefined;
    try {
      const uploaded = await api.uploadImage(token, dataUrl, `poster-${Date.now()}`);
      return uploaded.url;
    } catch {
      return undefined;
    }
  }

  function clearMediaPreview() {
    if (mediaPreview) URL.revokeObjectURL(mediaPreview);
    setMediaPreview("");
    setMediaFile(null);
    setVoiceFile(null);
    setVideoPoster("");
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
      setError(t(locale, "pickValidDate"));
      return;
    }
    if (+when - Date.now() < 5 * 60 * 1000) {
      setError(t(locale, "scheduleFiveMin"));
      return;
    }
    if (title.trim().length < 3) {
      setError(t(locale, "addHeadlineRequest"));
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
      setScheduleStatus(message || t(locale, "requestSentAdmin"));
      setTitle("");
      setBody("");
      setScheduledAt(defaultScheduleLocal());
      setMode("update");
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotSendRequest"));
    } finally {
      setBusy(false);
    }
  }

  function onPickFile(picked: File | null, kind: "photo" | "video") {
    if (!picked) return;
    let file = picked;
    if (kind === "photo" && !file.type.startsWith("image/")) {
      setError(t(locale, "choosePhotoType"));
      return;
    }
    if (kind === "video" && !file.type.startsWith("video/")) {
      // Some Android gallery / file apps hand over videos with an empty type
      const ext = file.name.split(".").pop()?.toLowerCase() || "";
      const mime = VIDEO_EXT_MIME[ext];
      if (!mime) {
        setError(t(locale, "chooseVideoType"));
        return;
      }
      file = new File([file], file.name, { type: mime, lastModified: file.lastModified });
    }
    if (file.size > 48 * 1024 * 1024) {
      setError(t(locale, "fileTooLarge48"));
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
    const blocked = cameraAccessError();
    if (blocked) {
      setError(t(locale, "cameraUnavailable"));
      setLivePhase("idle");
      return;
    }
    try {
      const stream = await getCameraStream({ facingMode: "user", audio: true });
      await attachLiveStream(stream);
      setLivePhase("preview");
    } catch {
      setError(t(locale, "allowCameraMicSite"));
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
      setError(t(locale, "openCameraFirst"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const headline = title.trim() || `${t(locale, "liveOnAir")} · ${user.name}`;
      const details =
        body.trim() ||
        tf(locale, "liveNowFrom", {
          place: placeLine || user.location.district || t(locale, "theLocality"),
        });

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
      const mime = pickLiveRecorderMime();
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
                  name: publisher.name || t(locale, "guest"),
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
        setError(t(locale, "liveNeedsRefresh"));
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
      setError(err instanceof Error ? err.message : t(locale, "couldNotGoLive"));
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
      setError(err instanceof Error ? err.message : t(locale, "couldNotEndLive"));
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
      const file = liveClipFile(blob, mimeType);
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
      setError(t(locale, "noClipToShare"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const uploadFile =
        clipFile.type.includes(";") || !clipFile.type
          ? liveClipFile(clipFile, clipFile.type || "video/webm")
          : clipFile;
      const uploaded = await api.uploadMedia(token, uploadFile);
      const clipSrc = URL.createObjectURL(uploadFile);
      const posterUrl = await uploadPoster(await captureCoverFrame(clipSrc));
      URL.revokeObjectURL(clipSrc);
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
        ...(posterUrl ? { posterUrl } : {}),
        title: title.trim() || undefined,
        body: body.trim() || undefined,
      });
      setPosts((prev) => dedupePostsById([post, ...prev.filter((p) => p.id !== post.id)]));
      closeLiveSheet();
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotShareClip"));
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
      setError(err instanceof Error ? err.message : t(locale, "couldNotRemoveLive"));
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
      setError(t(locale, "signInToPost"));
      return;
    }
    if (!canPost) {
      setError(t(locale, "signInToPost"));
      return;
    }

    const isBroadcastMode = mode === "live" || mode === "press_meet";
    if (isBroadcastMode && needsSchedule && !activeSessionId) {
      await submitScheduleRequest();
      return;
    }

    if (mode === "photo" && !photoUrls.length) {
      setError(t(locale, "addAtLeastOnePhoto"));
      return;
    }
    if (mode === "video" && !mediaFile) {
      setError(t(locale, "addVideoFirst"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      await getDeviceLocation().catch(() => null);
      let mediaUrl: string | undefined;
      let mediaUrls: string[] | undefined;
      let posterUrl: string | undefined;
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
        posterUrl = await uploadPoster(
          videoPoster || (mediaPreview ? await captureCoverFrame(mediaPreview) : null),
        );
      } else if (mode === "update" && voiceFile) {
        const uploaded = await api.uploadVoice(token, voiceFile);
        mediaUrl = uploaded.url;
        track("voice_post", {});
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
          ? t(locale, "liveFromGround")
          : mode === "press_meet"
            ? t(locale, "pressMeet")
            : mode === "video"
              ? t(locale, "videoReport")
              : mode === "photo"
                ? t(locale, "photoUpdate")
                : "");
      const details =
        body.trim() ||
        (mode === "live"
          ? t(locale, "liveReporterBody")
          : mode === "press_meet"
            ? t(locale, "pressMeetBody")
            : mode === "video"
              ? t(locale, "videoReportBody")
              : mode === "photo"
                ? t(locale, "photoUpdateBody")
                : voiceFile
                  ? t(locale, "voiceNote")
                  : "");
      if (headline.length < 3 || details.length < 3) {
        setError(t(locale, "addHeadlineDetail"));
        setBusy(false);
        return;
      }

      const { post, held } = await api.createPost(token, {
        title: headline,
        body: details,
        type: postType,
        language: locale,
        mediaUrl,
        ...(mediaUrls?.length ? { mediaUrls } : {}),
        ...(posterUrl ? { posterUrl } : {}),
      });
      if (held) {
        setHeldNotice(true);
      } else {
        setPosts((prev) => dedupePostsById([post, ...prev.filter((p) => p.id !== post.id)]));
      }
      closeCompose();
    } catch (err) {
      setError(submitErrorMessage(locale, err, "couldNotPublish"));
    } finally {
      setBusy(false);
    }
  }

  const feedTotal = visiblePosts.length;
  const feedPosition = feedTotal > 0 ? feedIndex + 1 : 0;

  const feedModeOptions = (
    [
      ["forYou", "feedForYou"],
      ["latest", "feedLatest"],
      ["following", "feedFollowing"],
    ] as [FeedMode, "feedForYou" | "feedLatest" | "feedFollowing"][]
  ).filter(([key]) => !guest || key !== "following");

  function chooseFeedMode(key: FeedMode) {
    setFeedMode(key);
    localStorage.setItem(FEED_MODE_KEY, key);
    window.dispatchEvent(new Event("akasavani-feed-mode"));
    setFilterSheetOpen(false);
  }

  const feedSearchField = (
    <SearchField
      value={searchDraft}
      onChange={(value) => {
        searchDraftRef.current = value;
        setSearchDraft(value);
        if (!value.trim()) setSearchQ("");
      }}
      onSearch={() => {
        setSearchQ(searchDraftRef.current.trim());
        setFilterSheetOpen(false);
      }}
      placeholder={t(locale, "searchFeed")}
      aria-label={t(locale, "searchFeed")}
    />
  );

  const feedToolbar =
    !composeOpen && !liveSheetOpen ? (
      mobileFeed ? (
        <div className="feed-mobile-tools">
          <button
            type="button"
            className={`feed-tool-btn ${feedMode !== "forYou" || searchQ ? "is-active" : ""}`}
            aria-label={t(locale, "feedModeAria")}
            aria-expanded={filterSheetOpen}
            onClick={() => setFilterSheetOpen(true)}
          >
            <SlidersHorizontal aria-hidden size={21} strokeWidth={1.9} />
          </button>
        </div>
      ) : (
        <div className="feed-search-bar">
          {feedSearchField}
          <div className="feed-mode-row" role="tablist" aria-label={t(locale, "feedModeAria")}>
            {feedModeOptions.map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={feedMode === key}
                className={`scope-btn ${feedMode === key ? "is-active" : ""}`}
                onClick={() => chooseFeedMode(key)}
              >
                {t(locale, label)}
              </button>
            ))}
          </div>
        </div>
      )
    ) : null;

  return (
    <div className="feed-shell">
      {feedToolbar && toolbarHost ? createPortal(feedToolbar, toolbarHost) : null}
      {mobileFeed && filterSheetOpen && !composeOpen && !liveSheetOpen
        ? createPortal(
            <div
              className="feed-side-sheet"
              role="dialog"
              aria-modal="true"
              aria-label={t(locale, "feedModeAria")}
            >
              <button
                type="button"
                className="feed-side-sheet-backdrop"
                aria-label={t(locale, "close")}
                onClick={() => setFilterSheetOpen(false)}
              />
              <div className="feed-side-sheet-panel">
                <div className="feed-side-sheet-head">
                  <strong>{t(locale, "feedModeAria")}</strong>
                  <button
                    type="button"
                    className="feed-tool-btn"
                    aria-label={t(locale, "close")}
                    onClick={() => setFilterSheetOpen(false)}
                  >
                    <X aria-hidden size={20} strokeWidth={2} />
                  </button>
                </div>
                {feedSearchField}
                <div
                  className="feed-side-mode-list"
                  role="listbox"
                  aria-label={t(locale, "feedModeAria")}
                >
                  {feedModeOptions.map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      role="option"
                      aria-selected={feedMode === key}
                      className={`feed-side-mode ${feedMode === key ? "is-active" : ""}`}
                      onClick={() => chooseFeedMode(key)}
                    >
                      {t(locale, label)}
                    </button>
                  ))}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
      {browsingAll && scope === "all" && !error && !composeOpen && !liveSheetOpen && feedIndex === 0 && (
        <div className="feed-scope-pill" role="status">
          <span>{t(locale, "showingAllIndia")}</span>
          <button type="button" onClick={backToMyDistrict}>
            {tf(locale, "backToDistrict", { district: place?.district || "" })}
          </button>
        </div>
      )}
      {heldNotice && (
        <div className="feed-shell-error">
          <Toast tone="info" onClose={() => setHeldNotice(false)}>
            {t(locale, "postHeldForReview")}
          </Toast>
        </div>
      )}
      {error && !composeOpen && !liveSheetOpen && (
        <div className="feed-shell-error">
          <Banner tone="danger" size="sm" title={t(locale, "feed")}>
            <div className="flex flex-wrap items-center gap-2">
              <span>{error}</span>
              <Button type="button" size="sm" variant="ghost" onClick={() => void load()}>
                {t(locale, "retry")}
              </Button>
            </div>
          </Banner>
        </div>
      )}
      <button
        type="button"
        className="feed-swipe-nav is-prev"
        aria-label={t(locale, "previousPost")}
        onClick={() => goSlide(-1)}
        disabled={feedTotal <= 1 || feedIndex <= 0}
      >
        ‹
      </button>
      <div
        ref={feedRef}
        className="swipe-feed"
        tabIndex={0}
        aria-label={tf(locale, "feedAria", { n: feedPosition, total: feedTotal || 0 })}
      >
        {visiblePosts.map((post, index) => (
          <div key={post.id} className="swipe-slide" data-post-id={post.id}>
            {post.sponsored ? (
              <SponsoredCard ad={post.sponsored} locale={locale} variant="story" />
            ) : (
              <PostCard
                post={post}
                variant="story"
                feedPosition={postNumbers[index]}
                feedTotal={realPostCount}
                onChange={handlePostChange}
                onDelete={handlePostDelete}
                onFollowChange={handleFollowChange}
              />
            )}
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
        {!loading && !visiblePosts.length && user && !user.location.district && scope !== "all" && (
          <div className="swipe-slide">
            <MissingDistrictPrompt locale={locale} />
          </div>
        )}
        {!loading && !visiblePosts.length && !(user && !user.location.district && scope !== "all") && (
          <div className="swipe-slide">
            <EmptyState
              icon={Megaphone}
              className="w2-empty glass"
              title={
                districtIsQuiet
                  ? tf(locale, "feedEmptyDistrictTitle", { district: place?.district || "" })
                  : t(locale, "nothingInFeed")
              }
              description={
                searchQ
                  ? t(locale, "noFeedSearchResults")
                  : guest
                    ? t(locale, "guestFeedEmptyHint")
                    : feedMode === "following"
                    ? t(locale, "followingEmpty")
                    : districtIsQuiet
                      ? t(locale, "feedEmptyDistrictHint")
                      : t(locale, "feedEmptyHint")
              }
              action={
                <div className="feed-empty-actions">
                  {canPost ? (
                    <Button size="sm" variant="primary" onClick={() => setComposeOpen(true)}>
                      {t(locale, "writeAPost")}
                    </Button>
                  ) : guest ? (
                    <Button size="sm" variant="primary" onClick={() => promptSignIn("post")}>
                      {t(locale, "guestJoin")}
                    </Button>
                  ) : (
                    <p className="meta !mt-0">{t(locale, "signInToShare")}</p>
                  )}
                  {districtIsQuiet && !guest && (
                    <Button size="sm" variant="tonal" onClick={browseAllIndia}>
                      {t(locale, "browseAllIndia")}
                    </Button>
                  )}
                </div>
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
        aria-label={t(locale, "nextPost")}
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

      {liveSheetOpen && canInstantLive(user) && (
        <FeedLiveSheet
          locale={locale}
          placeLine={placeLine}
          livePhase={livePhase}
          liveSeconds={liveSeconds}
          title={title}
          onTitleChange={setTitle}
          busy={busy}
          error={error}
          clipPreview={clipPreview}
          joinRequests={joinRequests}
          guestTiles={guestTiles}
          liveVideoRef={liveVideoRef}
          onClose={closeLiveSheet}
          onStartPreview={() => void startLivePreview()}
          onGoLive={() => void goLiveOnFeed()}
          onEndLive={() => endLiveOnFeed()}
          onShareClip={() => void shareLiveClip()}
          onDiscardClip={() => void discardLiveClip()}
          onReviewJoin={(id, status) => void reviewJoin(id, status)}
          clipFile={clipFile}
        />
      )}

      {composeOpen && canPost && (
        <FeedComposeSheet
          locale={locale}
          user={user}
          placeLine={placeLine}
          composeModes={composeModes}
          mode={mode}
          onPickMode={pickMode}
          mySessions={mySessions}
          onBeginApprovedSession={beginApprovedSession}
          title={title}
          onTitleChange={setTitle}
          body={body}
          onBodyChange={setBody}
          type={type}
          onTypeChange={setType}
          photoUploadReset={photoUploadReset}
          onPhotoUrlsChange={setPhotoUrls}
          videoInputRef={videoInputRef}
          mediaFile={mediaFile}
          mediaPreview={mediaPreview}
          onPickVideo={(file) => onPickFile(file, "video")}
          videoPoster={videoPoster}
          onVideoPosterChange={setVideoPoster}
          needsSchedule={needsSchedule}
          activeSessionId={activeSessionId}
          politician={politician}
          scheduledAt={scheduledAt}
          onScheduledAtChange={setScheduledAt}
          scheduleStatus={scheduleStatus}
          error={error}
          busy={busy}
          onClose={closeCompose}
          onSubmit={createPost}
          voiceFile={voiceFile}
          onVoiceChange={setVoiceFile}
        />
      )}
    </div>
  );
}

