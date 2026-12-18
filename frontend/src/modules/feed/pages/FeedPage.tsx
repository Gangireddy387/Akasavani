"use client";

import "@/styles/05-feed.css";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { PostCard } from "../components/PostCard";
import { FeedComposeSheet } from "../components/FeedComposeSheet";
import { FeedLiveSheet, type LivePhase } from "../components/FeedLiveSheet";
import { useFeedRealtimeEvents } from "../hooks/useFeedRealtimeEvents";
import { useFeedSwipe } from "../hooks/useFeedSwipe";
import {
  type ComposeMode,
  type FeedScope,
  FEED_PREFETCH_REMAINING,
  FEED_SCOPE_KEY,
  LIVE_MAX_MS,
  dedupePostsById,
  defaultScheduleLocal,
  filterFeedPosts,
  isHorizontalFeed,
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
import { Banner, Button, EmptyState, Skeleton } from "@/shared/components/ui";
import {
  readFeedContentPrefs,
  type FeedContentPrefs,
} from "@/shared/feed/preferences";
import { getRealtime } from "@/shared/realtime/socket";
import { startLivePublisher, startLiveRoom } from "@/shared/realtime/liveWebRtc";
import { resolveMediaUrl } from "@/shared/utils/mediaUrl";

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
  const [scope, setScope] = useState<FeedScope>("district");
  const [composeOpen, setComposeOpen] = useState(false);
  const [liveSheetOpen, setLiveSheetOpen] = useState(false);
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

  const visiblePosts = useMemo(
    () => filterFeedPosts(posts, contentPrefs),
    [posts, contentPrefs],
  );

  const { feedIndex, setFeedIndex, goSlide, scrollFeedToStart } = useFeedSwipe({
    feedRef,
    composeOpen,
    liveSheetOpen,
    visibleCount: visiblePosts.length,
  });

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

  function buildFeedQuery(nextScope: FeedScope, cursor?: string | null) {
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

  useFeedRealtimeEvents({
    userId: user?.id,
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
        <FeedLiveSheet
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
        />
      )}
    </div>
  );
}

