"use client";

import { X } from "lucide-react";
import { FormEvent, memo, useEffect, useMemo, useState, type SyntheticEvent } from "react";
import Link from "next/link";
import type { Post } from "@/shared/services/api-client";
import { api } from "@/shared/services/api-client";
import { useAuth } from "@/shared/providers/AuthProvider";
import { TipAuthorSheet } from "./TipAuthorSheet";
import { t, tf } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { getDeviceLocation } from "@/shared/utils/geolocation";
import { canManageReporters } from "@/shared/utils/roles";
import { shareAkasavaniItem } from "@/shared/utils/whatsappShare";
import { promptSignIn } from "@/shared/guest/signInPrompt";
import { track } from "@/shared/analytics/analytics";
import { submitErrorMessage } from "@/shared/moderation/moderationError";
import {
  Banner,
  Button,
  Chip,
  ConfirmDialog,
  MediaGallery,
  PhotoViewer,
  Select,
} from "@/shared/components/ui";
import { SafeImage } from "@/shared/components/ui/SafeImage";
import { shapeFromRatio, usePhotoShape, type FeedPhotoShape } from "../utils/photoShape";
import {
  IconComment,
  IconLike,
  IconReport,
  IconShare,
  IconUnlike,
} from "@/shared/components/NavIcons";
import { LiveViewer } from "./LiveViewer";
import { LiveReplay } from "./LiveReplay";
import { localVoiceChip, trustBadgeLabel } from "@/shared/utils/trustBadge";
import { resolveMediaUrl } from "@/shared/utils/mediaUrl";
import { useDataSaver } from "@/shared/media/dataSaver";
import { ReadAloudButton } from "@/shared/voice/ReadAloudButton";

const TYPE_TONE: Record<string, string> = {
  news: "var(--tone-news)",
  incident: "var(--tone-incident)",
  civic: "var(--tone-civic)",
  general: "var(--tone-general)",
  job: "var(--tone-job)",
  event: "var(--tone-event)",
  alert: "#c62828",
  classified: "#2e7d32",
  video: "#0b5563",
  live: "#c62828",
  press_meet: "#6a1b9a",
};

function isAudioUrl(url?: string) {
  if (!url) return false;
  return /\.(m4a|mp3|wav|aac)(\?|#|$)/i.test(url) || /\/(aud|voice)-[^/]+$/.test(url.split(/[?#]/)[0]);
}

function isVideoUrl(url?: string) {
  if (!url) return false;
  return /\.(mp4|webm|ogg|mov)(\?|$)/i.test(url) || url.includes("/video-");
}

const LOCAL_HREF: Record<string, string> = {
  job: "/app/jobs",
  event: "/app/events",
  civic: "/app/civic",
  alert: "/app/alerts",
  classified: "/app/classifieds",
  live: "/app",
  press_meet: "/app",
};

function localCtaLabel(locale: Locale, type: string) {
  if (type === "job") return t(locale, "openJobs");
  if (type === "event") return t(locale, "openEvents");
  if (type === "civic") return t(locale, "openCivic");
  if (type === "alert") return t(locale, "openAlerts");
  if (type === "classified") return t(locale, "openClassifieds");
  if (type === "live") return t(locale, "watchLive");
  if (type === "press_meet") return t(locale, "pressMeet");
  return t(locale, "open");
}

function localizedTypeLabel(
  locale: Locale,
  post: Post,
  isOnAirLive: boolean,
  videoSrc?: string,
) {
  if (post.type === "press_meet") {
    if (isOnAirLive) return t(locale, "pressMeetOnAir");
    if (videoSrc) return t(locale, "pressMeet");
    return t(locale, "pressMeetEnded");
  }
  if (post.type === "live" && isOnAirLive) return t(locale, "liveOnAir");
  if (post.type === "live" && videoSrc) return t(locale, "live");
  if (post.type === "live") {
    return post.sourceModule ? t(locale, "liveSoon") : t(locale, "liveEnded");
  }
  if (post.type === "news") return t(locale, "typeNews");
  if (post.type === "incident") return t(locale, "typeIncident");
  if (post.type === "general") return t(locale, "typeGeneral");
  if (post.type === "civic") return t(locale, "typeCivic");
  if (post.type === "video") return t(locale, "video");
  if (post.type === "job") return t(locale, "jobs");
  if (post.type === "event") return t(locale, "events");
  if (post.type === "alert") return t(locale, "alerts");
  if (post.type === "classified") return t(locale, "classifieds");
  return post.type;
}

function civicStatusLabel(locale: Locale, status: string) {
  if (status === "open") return t(locale, "open");
  if (status === "in_progress") return t(locale, "inProgress");
  if (status === "resolved") return t(locale, "resolved");
  if (status === "closed") return t(locale, "closed");
  if (status === "pending") return t(locale, "pending");
  return status.replace("_", " ");
}

function localItemHref(post: Post) {
  if (post.href && post.href.includes("?id=")) return post.href;
  const base = LOCAL_HREF[post.type];
  const rawId = post.id.includes(":") ? post.id.slice(post.id.indexOf(":") + 1) : "";
  if (base && rawId && post.type !== "live" && post.type !== "press_meet") {
    return `${base}?id=${encodeURIComponent(rawId)}`;
  }
  return post.href || base || "/app";
}

export const PostCard = memo(PostCardView);

function PostCardView({
  post,
  onChange,
  onDelete,
  onFollowChange,
  variant = "card",
  feedPosition,
  feedTotal,
}: {
  post: Post;
  onChange?: (next: Post) => void;
  onDelete?: (postId: string) => void;
  onFollowChange?: (authorId: string, following: boolean) => void;
  variant?: "card" | "story";
  feedPosition?: number;
  feedTotal?: number;
}) {
  const { token, locale, user } = useAuth();
  const dataSaver = useDataSaver();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [commentOpen, setCommentOpen] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("spam");
  const [tipOpen, setTipOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  const likeCount = post.likeCount ?? post.likes?.length ?? 0;
  const commentCount = post.commentCount ?? post.comments?.length ?? 0;
  const viewCount = post.viewCount ?? 0;
  const accent = TYPE_TONE[post.type] || "var(--primary)";
  const comments = post.comments || [];
  const isLocal =
    post.sourceModule === "job" ||
    post.sourceModule === "event" ||
    post.sourceModule === "civic" ||
    post.sourceModule === "alert" ||
    post.sourceModule === "classified" ||
    (post.sourceModule === "live" && post.civicStatus !== "live") ||
    post.id.startsWith("job:") ||
    post.id.startsWith("event:") ||
    post.id.startsWith("civic:") ||
    post.id.startsWith("alert:") ||
    post.id.startsWith("classified:") ||
    post.id.startsWith("live:");
  const allMedia = useMemo(() => {
    const raw = post.mediaUrls?.length
      ? post.mediaUrls
      : post.mediaUrl
        ? [post.mediaUrl]
        : [];
    return raw.map((url) => resolveMediaUrl(url)).filter(Boolean);
  }, [post.mediaUrls, post.mediaUrl]);
  const mediaList = useMemo(() => allMedia.filter((url) => !isAudioUrl(url)), [allMedia]);
  const audioSrc = allMedia.find((url) => isAudioUrl(url)) || "";
  const readAloudText = [post.title, post.body].filter(Boolean).join(". ");
  const isLive = post.type === "live" || post.type === "press_meet";
  const isVideoPost =
    post.type === "video" ||
    (isLive && !!mediaList[0] && isVideoUrl(mediaList[0])) ||
    (mediaList.length === 1 && isVideoUrl(mediaList[0]));
  const videoSrc = isVideoPost ? mediaList[0] : undefined;
  const posterSrc = videoSrc && post.posterUrl ? resolveMediaUrl(post.posterUrl) : "";
  // Without a chosen cover, a media fragment makes browsers paint an early frame instead of black
  const videoPlaySrc =
    videoSrc && !posterSrc && !videoSrc.includes("#") ? `${videoSrc}#t=0.1` : videoSrc;
  const isOnAirLive = Boolean(
    isLive && post.isOnAir && !post.id.startsWith("live:"),
  );
  const isHost = Boolean(
    user?.id && post.authorId && String(user.id) === String(post.authorId),
  );
  const isAdmin = canManageReporters(user);
  const isRealPost = Boolean(post.id && !post.id.includes(":"));
  // Author or admin can delete from the feed (including live)
  const canDelete = Boolean(token && isRealPost && (isHost || isAdmin));
  // Visitors see Follow too; tapping it asks them to join.
  const canFollow = Boolean(post.authorId && !isHost && post.authorId !== user?.id);
  const joiners = post.approvedJoiners || [];
  const myJoin = post.myJoinStatus;

  useEffect(() => {
    if (!commentOpen || !isRealPost) return;
    const haveComments = (post.comments?.length || 0) > 0;
    const needsFetch = !haveComments && (post.commentCount || 0) > 0;
    if (!needsFetch && haveComments) return;
    if (!needsFetch && (post.commentCount || 0) === 0) return;

    let cancelled = false;
    setCommentsLoading(true);
    void api
      .post(post.id, token)
      .then((data) => {
        if (cancelled || !data.post) return;
        onChange?.({
          ...post,
          ...data.post,
          likes: data.post.likes || [],
          comments: data.post.comments || [],
          likeCount: data.post.likeCount ?? data.post.likes?.length ?? post.likeCount,
          commentCount:
            data.post.commentCount ?? data.post.comments?.length ?? post.commentCount,
        });
      })
      .catch(() => {
        /* keep counts-only UI */
      })
      .finally(() => {
        if (!cancelled) setCommentsLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commentOpen, post.id]);

  function toggleComments() {
    setCommentOpen((v) => !v);
  }
  const typeLabel = localizedTypeLabel(locale, post, isOnAirLive, videoSrc);

  const singlePhoto = !videoSrc && mediaList.length === 1 ? mediaList[0] : "";
  // Videos take their shape from the cover frame, or from the clip itself once metadata loads
  const [videoShape, setVideoShape] = useState<FeedPhotoShape | null>(null);
  const coverShape = usePhotoShape(videoSrc ? posterSrc || null : mediaList[0]);
  const mediaShape = videoSrc ? coverShape ?? videoShape : coverShape;
  const shapeClass =
    mediaShape === "square" || mediaShape === "portrait" ? `is-shape-${mediaShape}` : "";
  function onVideoMetadata(e: SyntheticEvent<HTMLVideoElement>) {
    const { videoWidth, videoHeight } = e.currentTarget;
    if (videoWidth && videoHeight) setVideoShape(shapeFromRatio(videoWidth / videoHeight));
  }
  const coverStyle = useMemo(() => {
    if (videoSrc || mediaList.length > 0) {
      return { background: "var(--inverse-surface)" } as const;
    }
    return {
      background: `linear-gradient(145deg, ${accent} 0%, var(--cover-mid, var(--on-primary-container)) 55%, var(--cover-end, var(--inverse-surface)) 100%)`,
    } as const;
  }, [accent, mediaList.length, videoSrc]);

  const place = [post.location.village || post.location.mandal, post.location.district]
    .filter(Boolean)
    .join(", ");

  const summary =
    post.body.length > 420 ? `${post.body.slice(0, 417).trimEnd()}…` : post.body;

  const localMeta = [
    post.startsAt
      ? tf(locale, "startsAtLabel", {
          when: new Date(post.startsAt).toLocaleString(undefined, {
            day: "2-digit",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          }),
        })
      : null,
    post.venue ? tf(locale, "venueLabel", { venue: post.venue }) : null,
    post.salary ? tf(locale, "payLabel", { salary: post.salary }) : null,
    post.civicStatus
      ? tf(locale, "statusLabel", { status: civicStatusLabel(locale, post.civicStatus) })
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  async function requestJoin() {
    if (!token) {
      promptSignIn("join_live");
      return;
    }
    if (busy || isHost) return;
    setBusy(true);
    setStatus("");
    try {
      const { request, message } = await api.requestJoinLive(token, post.id);
      onChange?.({
        ...post,
        myJoinStatus: request.status,
      });
      setStatus(message || t(locale, "joinRequestSent"));
    } catch (err) {
      setStatus(err instanceof Error ? err.message : t(locale, "couldNotRequestJoin"));
    } finally {
      setBusy(false);
    }
  }

  async function setLiked(wantLiked: boolean) {
    if (!token) {
      promptSignIn("like");
      return;
    }
    if (busy) return;
    if (Boolean(post.likedByMe) === wantLiked) return;
    setBusy(true);
    setStatus("");
    const prev = {
      likedByMe: post.likedByMe,
      likeCount,
      likedFrom: post.likedFrom,
      recentAppreciations: post.recentAppreciations,
    };
    // Optimistic UI — write path stays cheap; reconcile from slim API response
    onChange?.({
      ...post,
      likedByMe: wantLiked,
      likeCount: Math.max(0, likeCount + (wantLiked ? 1 : -1)),
    });
    try {
      const location = await getDeviceLocation();
      const res = await api.likePost(token, post.id, location);
      onChange?.({
        ...post,
        likedByMe: res.likedByMe,
        likeCount: res.likeCount,
        likedFrom: res.likedFrom ?? null,
        recentAppreciations: res.recentAppreciations ?? post.recentAppreciations,
      });
      setStatus(res.likedByMe ? t(locale, "like") : t(locale, "unlike"));
    } catch (err) {
      onChange?.({
        ...post,
        likedByMe: prev.likedByMe,
        likeCount: prev.likeCount,
        likedFrom: prev.likedFrom,
        recentAppreciations: prev.recentAppreciations,
      });
      setStatus(err instanceof Error ? err.message : t(locale, "couldNotUpdateLike"));
    } finally {
      setBusy(false);
    }
  }

  async function submitComment(e: FormEvent) {
    e.preventDefault();
    if (!token || busy || !commentText.trim()) return;
    setBusy(true);
    setStatus("");
    try {
      const res = await api.commentPost(token, post.id, commentText.trim());
      const nextComments = [...(post.comments || []), res.comment];
      onChange?.({
        ...post,
        comments: nextComments,
        commentCount: res.commentCount ?? nextComments.length,
      });
      setCommentText("");
      setStatus(t(locale, "commentPosted"));
    } catch (err) {
      setStatus(submitErrorMessage(locale, err, "couldNotComment"));
    } finally {
      setBusy(false);
    }
  }

  async function sharePost() {
    track("share_click", { module: "post", district: post.location.district || null });
    const result = await shareAkasavaniItem({
      module: "post",
      id: post.id,
      title: post.title,
      detail: post.body,
      district: post.location.district,
      mandal: post.location.mandal,
      place: place || post.location.district,
    });
    if (result === "shared" || result === "whatsapp") setStatus(t(locale, "sharedOnWhatsApp"));
    else if (result === "copied") setStatus(t(locale, "copiedDistrictLink"));
    else if (result === "unavailable") setStatus(t(locale, "shareUnavailable"));
  }

  function tipAuthor() {
    if (!post.author?.upiVpa) return;
    setTipOpen(true);
  }

  async function reportPost() {
    if (!token || busy || post.reportedByMe) return;
    setBusy(true);
    setStatus("");
    try {
      const location = await getDeviceLocation();
      const res = await api.reportPost(token, post.id, location, reportReason);
      onChange?.({
        ...post,
        reportedByMe: true,
        reportedFrom: res.reportedFrom ?? post.reportedFrom ?? null,
        reportCount: (post.reportCount || 0) + (res.message?.includes("already") ? 0 : 1),
      });
      setReportOpen(false);
      setStatus(res.message || t(locale, "reported"));
    } catch (err) {
      setStatus(err instanceof Error ? err.message : t(locale, "couldNotReport"));
    } finally {
      setBusy(false);
    }
  }

  function openReport() {
    if (!token) {
      promptSignIn("report");
      return;
    }
    setReportOpen(true);
  }

  async function toggleFollow() {
    if (!token) {
      promptSignIn("follow");
      return;
    }
    if (!canFollow || busy) return;
    setBusy(true);
    setStatus("");
    try {
      if (post.followedByMe) {
        await api.unfollowUser(token, post.authorId);
        onChange?.({ ...post, followedByMe: false });
        onFollowChange?.(post.authorId, false);
      } else {
        await api.followUser(token, post.authorId);
        onChange?.({ ...post, followedByMe: true });
        onFollowChange?.(post.authorId, true);
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : t(locale, "couldNotSave"));
    } finally {
      setBusy(false);
    }
  }

  async function blockAuthor() {
    if (!token || !post.authorId || isHost) return;
    setBusy(true);
    setStatus("");
    try {
      await api.blockUser(token, post.authorId);
      setStatus(t(locale, "authorBlocked"));
      onDelete?.(post.id);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : t(locale, "couldNotBlock"));
    } finally {
      setBusy(false);
    }
  }

  function askDelete() {
    if (!token || busy || !canDelete) return;
    setConfirmDelete(true);
  }

  async function confirmDeletePost() {
    if (!token || busy || !canDelete) return;
    setBusy(true);
    setStatus("");
    try {
      await api.deleteOwnPost(token, post.id);
      setConfirmDelete(false);
      onDelete?.(post.id);
      setStatus(t(locale, "deleted"));
    } catch (err) {
      setStatus(err instanceof Error ? err.message : t(locale, "couldNotDelete"));
    } finally {
      setBusy(false);
    }
  }

  const actionBar = (
    <div className="post-actions" role="group" aria-label={t(locale, "postActions")}>
      <button
        type="button"
        className={`post-icon-btn ${post.likedByMe ? "is-liked" : ""}`}
        onClick={() => void setLiked(true)}
        disabled={busy || !!post.likedByMe}
        aria-label={t(locale, "like")}
        title={t(locale, "like")}
      >
        <IconLike size={20} />
        <em>{likeCount}</em>
      </button>

      <button
        type="button"
        className={`post-icon-btn ${post.likedByMe ? "is-unlike-active" : ""}`}
        onClick={() => void setLiked(false)}
        disabled={busy || !post.likedByMe}
        aria-label={t(locale, "unlike")}
        title={t(locale, "unlike")}
      >
        <IconUnlike size={20} />
      </button>

      <button
        type="button"
        className={`post-icon-btn ${commentOpen ? "is-active" : ""}`}
        onClick={toggleComments}
        aria-expanded={commentOpen}
        aria-label={t(locale, "comment")}
        title={t(locale, "comment")}
      >
        <IconComment size={20} />
        <em>{commentCount}</em>
      </button>

      <button
        type="button"
        className={`post-icon-btn post-icon-flag ${post.reportedByMe ? "is-reported" : ""}`}
        onClick={openReport}
        disabled={busy || !!post.reportedByMe}
        aria-label={t(locale, "report")}
        title={t(locale, "report")}
      >
        <IconReport size={20} />
      </button>

      <button
        type="button"
        className="post-icon-btn"
        onClick={() => void sharePost()}
        aria-label={t(locale, "share")}
        title={t(locale, "share")}
      >
        <IconShare size={20} />
      </button>

    </div>
  );

  const liveFloatActions = (
    <div className="w2-live-float-rail" role="group" aria-label={t(locale, "liveActions")}>
      <button
        type="button"
        className={`w2-live-float-btn is-like ${post.likedByMe ? "is-on" : ""}`}
        onClick={() => void setLiked(!post.likedByMe)}
        disabled={busy}
        aria-pressed={!!post.likedByMe}
        aria-label={post.likedByMe ? t(locale, "unlike") : t(locale, "like")}
        title={post.likedByMe ? t(locale, "unlike") : t(locale, "like")}
      >
        <span className="w2-live-float-orb">
          <IconLike size={20} />
        </span>
        <em>{likeCount}</em>
      </button>

      <button
        type="button"
        className={`w2-live-float-btn is-comment ${commentOpen ? "is-on" : ""}`}
        onClick={toggleComments}
        aria-expanded={commentOpen}
        aria-label={t(locale, "comment")}
        title={t(locale, "comment")}
      >
        <span className="w2-live-float-orb">
          <IconComment size={20} />
        </span>
        <em>{commentCount}</em>
      </button>

      <button
        type="button"
        className="w2-live-float-btn is-share"
        onClick={() => void sharePost()}
        aria-label={t(locale, "share")}
        title={t(locale, "share")}
      >
        <span className="w2-live-float-orb">
          <IconShare size={20} />
        </span>
        <em>{t(locale, "share")}</em>
      </button>

      <button
        type="button"
        className={`w2-live-float-btn is-flag ${post.reportedByMe ? "is-on" : ""}`}
        onClick={openReport}
        disabled={busy || !!post.reportedByMe}
        aria-label={t(locale, "report")}
        title={t(locale, "report")}
      >
        <span className="w2-live-float-orb">
          <IconReport size={20} />
        </span>
        <em>{t(locale, "report")}</em>
      </button>
    </div>
  );

  const deleteConfirm = (
    <ConfirmDialog
      open={confirmDelete}
      title={isOnAirLive ? t(locale, "deleteLiveQ") : t(locale, "deletePost")}
      message={
        isOnAirLive
          ? t(locale, "deleteLiveBody")
          : t(locale, "deletePostBody")
      }
      confirmLabel={t(locale, "delete")}
      cancelLabel={t(locale, "cancel")}
      busy={busy}
      onCancel={() => setConfirmDelete(false)}
      onConfirm={() => void confirmDeletePost()}
    />
  );

  const photoViewer = (
    <PhotoViewer
      urls={videoSrc ? [] : mediaList}
      index={viewerIndex}
      onIndexChange={setViewerIndex}
      onClose={() => setViewerIndex(null)}
      caption={post.title}
    />
  );

  const reportDialog = (
    <ConfirmDialog
      open={reportOpen}
      title={t(locale, "reportThisPost")}
      message={
        <Select
          size="sm"
          label={t(locale, "reason")}
          value={reportReason}
          onChange={(e) => setReportReason(e.target.value)}
          options={[
            { value: "spam", label: t(locale, "spamScam") },
            { value: "harassment", label: t(locale, "harassment") },
            { value: "false", label: t(locale, "falseMisleading") },
            { value: "unsafe", label: t(locale, "unsafeIllegal") },
            { value: "other", label: t(locale, "other") },
          ]}
        />
      }
      confirmLabel={t(locale, "sendReport")}
      cancelLabel={t(locale, "cancel")}
      danger={false}
      busy={busy}
      onCancel={() => setReportOpen(false)}
      onConfirm={() => void reportPost()}
    />
  );

  const commentPanel = commentOpen && (
    <div className="w2-comments">
      <div className="w2-comments-head">
        <p className="w2-comments-title">
          {tf(locale, "commentsCount", { n: commentCount })}
        </p>
        <button
          type="button"
          className="w2-comments-close"
          aria-label={t(locale, "close")}
          onClick={() => setCommentOpen(false)}
        >
          <X size={20} strokeWidth={2} aria-hidden />
        </button>
      </div>

      <div className="w2-comments-list">
        {commentsLoading && (
          <p className="w2-comments-empty">{t(locale, "loadingComments")}</p>
        )}
        {!commentsLoading && comments.length === 0 && (
          <p className="w2-comments-empty">{t(locale, "firstComment")}</p>
        )}
        {comments.map((c) => (
          <div key={c.id} className="w2-comment-item">
            <p className="w2-comment-author">{c.author?.name || t(locale, "neighbour")}</p>
            <p className="w2-comment-body">{c.body}</p>
            <p className="w2-comment-meta">
              {new Date(c.createdAt).toLocaleString(undefined, {
                day: "2-digit",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
          </div>
        ))}
      </div>

      {token ? (
        <form className="w2-comment-form" onSubmit={submitComment}>
          <input
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder={
              user
                ? tf(locale, "writeCommentAs", { name: user.name.split(" ")[0] })
                : t(locale, "writeComment")
            }
            maxLength={400}
            disabled={busy}
            autoFocus
          />
          <Button type="submit" size="sm" disabled={busy || !commentText.trim()}>
            {t(locale, "post")}
          </Button>
        </form>
      ) : (
        <div className="w2-comment-form">
          <Button type="button" size="sm" onClick={() => promptSignIn("comment")}>
            {t(locale, "guestJoinToComment")}
          </Button>
        </div>
      )}
    </div>
  );

  // Real live / press-meet broadcasts — full stage, not the post card grid
  if (variant === "story" && isLive && !isLocal) {
    const liveTitle =
      post.title?.trim() ||
      (post.type === "press_meet" ? t(locale, "pressMeet") : t(locale, "liveFromArea"));
    const hostName = post.author?.name || t(locale, "reporter");
    const hostInitial = hostName.trim().charAt(0).toUpperCase() || "A";
    const hostAvatar = post.author?.avatar ? resolveMediaUrl(post.author.avatar) : "";
    const joinedLine = joiners.length
      ? tf(locale, "joinedNames", { names: joiners.map((j) => j.name).join(", ") })
      : "";
    return (
      <article
        className={`w2-live-card ${isOnAirLive ? "is-onair" : ""} ${videoSrc ? "has-replay is-replay" : ""} ${commentOpen ? "is-commenting" : ""}`}
      >
        <div className="w2-live-stage">
          <div className="w2-live-media">
          {videoPlaySrc && <LiveReplay src={videoPlaySrc} poster={posterSrc} />}
          {isOnAirLive && !videoSrc && (
            <LiveViewer
              postId={post.id}
              active
              hostPreview={isHost}
              joinAsGuest={!isHost && myJoin === "approved"}
              localLabel={user?.name?.split(" ")[0] || t(locale, "you")}
            />
          )}
          {!isOnAirLive && !videoSrc && (
            <div className="w2-live-ended-stage">
              <span className="w2-live-ended-mark" aria-hidden />
              <p className="w2-live-ended-label">
                {post.type === "press_meet" ? t(locale, "pressMeetEnded") : t(locale, "liveEnded")}
              </p>
            </div>
          )}
          <div className="w2-live-scrim" aria-hidden />
          </div>

          <div className="w2-live-panel">
          <div className="w2-live-chrome-top">
            <div className="w2-live-badges">
              <span className={`w2-live-pill ${isOnAirLive ? "is-pulse" : "is-replay"}`}>
                <span className="w2-live-dot" aria-hidden />
                {typeLabel}
              </span>
              {isOnAirLive ? <span className="w2-live-now">{t(locale, "liveNow")}</span> : null}
            </div>
            <div className="w2-cover-top-right">
              {(() => {
                const chip = localVoiceChip({
                  verifiedLocal: post.verifiedLocal,
                  verified: post.author?.verified,
                  verifiedLocked: post.author?.verifiedLocked,
                });
                if (!chip) return null;
                return (
                  <span className="w2-verified">
                    {chip === "verified" ? t(locale, "verified") : t(locale, "localVoice")}
                  </span>
                );
              })()}
              {canDelete && (
                <button
                  type="button"
                  className="w2-cover-delete"
                  onClick={askDelete}
                  disabled={busy}
                  aria-label={t(locale, "deleteLive")}
                  title={t(locale, "deleteFromFeed")}
                >
                  {t(locale, "delete")}
                </button>
              )}
            </div>
          </div>

          {!commentOpen && (
            <div className="w2-live-identity">
              <span className="w2-live-avatar" aria-hidden>
                {hostAvatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={hostAvatar} alt="" />
                ) : (
                  hostInitial
                )}
              </span>
              <div className="w2-live-identity-copy">
                <p className="w2-live-host">
                  <span>{hostName}</span>
                  {canFollow ? (
                    <button
                      type="button"
                      className={`w2-follow-btn ${post.followedByMe ? "is-following" : ""}`}
                      onClick={() => void toggleFollow()}
                      disabled={busy}
                    >
                      {post.followedByMe ? t(locale, "followingLabel") : t(locale, "follow")}
                    </button>
                  ) : null}
                </p>
                <p className="w2-live-meta">{place || t(locale, "liveFromArea")}</p>
              </div>
            </div>
          )}

          {liveFloatActions}

          <div className="w2-live-chrome-bottom">
            {!commentOpen ? (
              <>
                <h3 className="w2-live-title">{liveTitle}</h3>
                {summary && summary !== liveTitle ? <p className="w2-live-blurb">{summary}</p> : null}
                {joinedLine ? <p className="w2-live-meta">{joinedLine}</p> : null}
              </>
            ) : (
              commentPanel
            )}

            {isOnAirLive && !isHost && (
              <div className="w2-join-row">
                {myJoin === "approved" ? (
                  <Chip tone="success">{t(locale, "onLiveWithHost")}</Chip>
                ) : myJoin === "pending" ? (
                  <Chip tone="tertiary">{t(locale, "joinRequestPending")}</Chip>
                ) : myJoin === "rejected" ? (
                  <Button type="button" size="sm" variant="tonal" disabled={busy} onClick={() => void requestJoin()}>
                    {t(locale, "requestAgain")}
                  </Button>
                ) : (
                  <Button type="button" size="sm" variant="primary" disabled={busy} onClick={() => void requestJoin()}>
                    {t(locale, "requestToJoin")}
                  </Button>
                )}
              </div>
            )}
            {isOnAirLive && isHost && (post.joinPendingCount || 0) > 0 && (
              <p className="w2-status-inline w2-live-status">
                {tf(locale, "hostJoinRequests", { n: post.joinPendingCount || 0 })}
              </p>
            )}
            {status && <p className="w2-status-inline w2-live-status">{status}</p>}
          </div>
          </div>
        </div>
        {deleteConfirm}
        {reportDialog}
      </article>
    );
  }

  if (variant === "story") {
    return (
      <article className={`w2-card w2-post-card ${commentOpen ? "is-commenting" : ""}`}>
        <div
          className={`w2-cover ${singlePhoto ? "has-photo" : ""} ${mediaList.length > 1 && !videoSrc ? "has-mosaic" : ""} ${videoSrc ? "has-video" : ""} ${shapeClass}`}
          style={coverStyle}
        >
          {singlePhoto ? (
            <>
              <SafeImage
                src={singlePhoto}
                alt=""
                fill
                className="w2-photo-backdrop"
                sizes="(max-width: 767px) 100vw, (max-width: 1179px) 50vw, 33vw"
              />
              <SafeImage
                src={singlePhoto}
                alt=""
                fill
                className="w2-cover-photo"
                sizes="(max-width: 767px) 100vw, (max-width: 1179px) 50vw, 33vw"
              />
              <button
                type="button"
                className="w2-photo-open"
                onClick={() => setViewerIndex(0)}
                aria-label={t(locale, "viewPhoto")}
              />
            </>
          ) : null}
          {videoSrc && posterSrc && (
            <SafeImage
              src={posterSrc}
              alt=""
              fill
              className="w2-photo-backdrop"
              sizes="(max-width: 767px) 100vw, (max-width: 1179px) 50vw, 33vw"
            />
          )}
          {videoSrc && (
            <video
              className="w2-cover-video"
              src={videoPlaySrc}
              poster={posterSrc || undefined}
              controls
              playsInline
              preload={posterSrc || dataSaver ? "none" : "metadata"}
              onLoadedMetadata={onVideoMetadata}
            />
          )}
          {mediaList.length > 1 && !videoSrc && (
            <div className="w2-cover-mosaic">
              <MediaGallery urls={mediaList} onOpen={setViewerIndex} />
            </div>
          )}
          <div className="w2-cover-top">
            <span className="w2-type" style={{ background: accent }}>
              {typeLabel}
            </span>
            <div className="w2-cover-top-right">
              {(() => {
                const chip = localVoiceChip({
                  verifiedLocal: post.verifiedLocal,
                  verified: post.author?.verified,
                  verifiedLocked: post.author?.verifiedLocked,
                });
                if (!chip) return null;
                return (
                  <span className="w2-verified">
                    {chip === "verified" ? t(locale, "verified") : t(locale, "localVoice")}
                  </span>
                );
              })()}
              {canDelete && (
                <button
                  type="button"
                  className="w2-cover-delete"
                  onClick={askDelete}
                  disabled={busy}
                  aria-label={t(locale, "deletePost")}
                  title={t(locale, "deleteFromFeed")}
                >
                  {t(locale, "delete")}
                </button>
              )}
              {token && !isHost && post.authorId && (
                <button
                  type="button"
                  className="w2-cover-delete"
                  onClick={() => void blockAuthor()}
                  disabled={busy}
                  aria-label={t(locale, "blockAuthor")}
                  title={t(locale, "blockAuthor")}
                >
                  {t(locale, "block")}
                </button>
              )}
            </div>
          </div>
          <div className="w2-cover-bottom">
            <p className="w2-source">
              {post.author?.name || t(locale, "citizen")}
              {canFollow ? (
                <button
                  type="button"
                  className={`w2-follow-btn ${post.followedByMe ? "is-following" : ""}`}
                  onClick={() => void toggleFollow()}
                  disabled={busy}
                >
                  {post.followedByMe ? t(locale, "followingLabel") : t(locale, "follow")}
                </button>
              ) : null}
              {(() => {
                const badge = trustBadgeLabel({
                  verified: post.author?.verified,
                  verifiedLocked: post.author?.verifiedLocked,
                  trustScore: post.author?.trustScore,
                  role: post.author?.role,
                }, locale);
                if (badge.kind === "new" && !post.author?.verified) return null;
                return (
                  <span
                    className={`w2-reporter-badge w2-reporter-badge--${badge.kind}`}
                    title={badge.title}
                  >
                    {badge.kind === "verified" ? "✓ " : ""}
                    {badge.kind === "verified"
                      ? t(locale, "verified")
                      : badge.kind === "trusted"
                        ? t(locale, "trusted")
                        : badge.label}
                  </span>
                );
              })()}
            </p>
            <p className="w2-place">{place}</p>
            {post.author?.upiVpa ? (
              <button type="button" className="w2-tip-btn" onClick={tipAuthor}>
                {t(locale, "tipViaUpi")}
              </button>
            ) : null}
          </div>
        </div>

        <div className="w2-body">
          {!commentOpen ? (
            <>
              <h3 className="w2-title">
                {post.title}
              </h3>
              <div className="w2-copy">
                {localMeta && <p className="w2-local-meta">{localMeta}</p>}
                <p className="w2-summary">{summary}</p>
                {audioSrc && (
                  <audio className="post-voice-note" src={audioSrc} controls preload="none" />
                )}
                {!isLive && (
                  <ReadAloudButton text={readAloudText} languageHint={post.language} locale={locale} />
                )}
              </div>
              <div className="w2-time-row">
                <p className="w2-time">
                  {new Date(post.createdAt).toLocaleString(undefined, {
                    day: "2-digit",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </p>
                {feedTotal != null && feedTotal > 0 && feedPosition != null && (
                  <p className="w2-feed-count" aria-label={tf(locale, "feedAria", { n: feedPosition, total: feedTotal })}>
                    <strong>{feedPosition}</strong>
                    <span>{t(locale, "outOf")}</span>
                    <strong>{feedTotal}</strong>
                    {viewCount > 0 && !isLocal ? (
                      <span className="w2-feed-views" title={t(locale, "views")}>
                        · {viewCount} {viewCount === 1 ? t(locale, "viewOne") : t(locale, "views")}
                      </span>
                    ) : null}
                  </p>
                )}
              </div>
            </>
          ) : (
            commentPanel
          )}
        </div>

        <footer className="w2-actions">
          {isLocal ? (
            <div className="w2-local-cta">
              <Link
                href={localItemHref(post)}
                className="w2-local-link"
              >
                {localCtaLabel(locale, post.type)} →
              </Link>
              <button type="button" className="post-icon-btn" onClick={() => void sharePost()}>
                <IconShare size={20} />
              </button>
            </div>
          ) : (
            actionBar
          )}
          {status && <p className="w2-status-inline">{status}</p>}
        </footer>
        {deleteConfirm}
        {reportDialog}
        {photoViewer}
        {tipOpen && post.author?.upiVpa ? (
          <TipAuthorSheet
            locale={locale}
            vpa={post.author.upiVpa}
            payee={post.author.upiName || post.author.name || "Akasavani"}
            authorName={post.author.name || t(locale, "localVoiceFallback")}
            onClose={() => setTipOpen(false)}
            onStatus={setStatus}
          />
        ) : null}
      </article>
    );
  }

  return (
    <article className="glass card fade-up">
      <div className="panel-head !mb-1">
        <div className="action-row min-w-0">
          <strong className="text-[length:var(--fs-md)] text-[var(--text)]">
            {post.author?.name || t(locale, "citizen")}
          </strong>
          {canFollow ? (
            <button
              type="button"
              className={`w2-follow-btn ${post.followedByMe ? "is-following" : ""}`}
              onClick={() => void toggleFollow()}
              disabled={busy}
            >
              {post.followedByMe ? t(locale, "followingLabel") : t(locale, "follow")}
            </button>
          ) : null}
          {(() => {
            const chip = localVoiceChip({
              verifiedLocal: post.verifiedLocal,
              verified: post.author?.verified,
              verifiedLocked: post.author?.verifiedLocked,
            });
            if (!chip) return null;
            return (
              <Chip tone="success">
                {chip === "verified" ? t(locale, "verified") : t(locale, "localVoice")}
              </Chip>
            );
          })()}
          <Chip tone="primary" className="uppercase tracking-wide">
            {typeLabel}
          </Chip>
          {canDelete && (
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={askDelete}>
              {t(locale, "delete")}
            </Button>
          )}
          {token && !isHost && post.authorId && (
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void blockAuthor()}>
              {t(locale, "block")}
            </Button>
          )}
        </div>
      </div>
      <p className="meta !mt-0">
        {place} · {new Date(post.createdAt).toLocaleString()}
      </p>
      <h3 className="card-title mt-2.5">
        {post.title}
      </h3>
      <p className="body-text !mt-2 whitespace-pre-wrap">{post.body}</p>
      {audioSrc && <audio className="post-voice-note mt-3" src={audioSrc} controls preload="none" />}
      <ReadAloudButton text={readAloudText} languageHint={post.language} locale={locale} className="mt-2" />
      {videoSrc && (
        <video
          className="w2-card-video mt-3 w-full rounded-[var(--radius-md)]"
          src={videoPlaySrc}
          poster={posterSrc || undefined}
          controls
          playsInline
          preload={posterSrc || dataSaver ? "none" : "metadata"}
        />
      )}
      {!videoSrc && mediaList.length > 0 && (
        <div className="mt-3">
          <MediaGallery urls={mediaList} onOpen={setViewerIndex} />
        </div>
      )}

      {post.likedByMe && post.likedFrom?.label && (
        <Banner tone="success" className="mt-3" title={t(locale, "yourLike")}>
          {tf(locale, "sentFrom", { place: post.likedFrom.label })}
        </Banner>
      )}

      <div className="mt-3">
        {actionBar}
        {commentPanel}
      </div>
      {post.author?.upiVpa ? (
        <button type="button" className="w2-tip-btn mt-2" onClick={tipAuthor}>
          {t(locale, "tipViaUpi")}
        </button>
      ) : null}
      {status && <p className="meta mt-2">{status}</p>}
      {deleteConfirm}
      {reportDialog}
      {photoViewer}
      {tipOpen && post.author?.upiVpa ? (
        <TipAuthorSheet
          locale={locale}
          vpa={post.author.upiVpa}
          payee={post.author.upiName || post.author.name || "Akasavani"}
          authorName={post.author.name || t(locale, "localVoiceFallback")}
          onClose={() => setTipOpen(false)}
          onStatus={setStatus}
        />
      ) : null}
    </article>
  );
}
