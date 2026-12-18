"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { Post } from "@/shared/services/api-client";
import { api } from "@/shared/services/api-client";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { getDeviceLocation } from "@/shared/utils/geolocation";
import { canManageReporters } from "@/shared/utils/roles";
import { shareAkasavaniItem } from "@/shared/utils/whatsappShare";
import { Banner, Button, Chip, ConfirmDialog, MediaGallery } from "@/shared/components/ui";
import {
  IconComment,
  IconLike,
  IconReport,
  IconShare,
  IconUnlike,
} from "@/shared/components/NavIcons";
import { LiveViewer } from "./LiveViewer";
import { trustBadgeLabel } from "@/shared/utils/trustBadge";

const TYPE_TONE: Record<string, string> = {
  news: "var(--tone-news)",
  incident: "var(--tone-incident)",
  civic: "var(--tone-civic)",
  general: "var(--tone-general)",
  job: "var(--tone-job)",
  event: "var(--tone-event)",
  alert: "#c62828",
  classified: "#2e7d32",
  video: "var(--sky-deep)",
  live: "#c62828",
  press_meet: "#6a1b9a",
};

function isVideoUrl(url?: string) {
  if (!url) return false;
  return /\.(mp4|webm|ogg|mov)(\?|$)/i.test(url) || url.includes("/video-");
}

const LOCAL_CTA: Record<string, { label: string; href: string }> = {
  job: { label: "Open Jobs", href: "/app/jobs" },
  event: { label: "Open Events", href: "/app/events" },
  civic: { label: "Open Civic", href: "/app/civic" },
  alert: { label: "Open Alerts", href: "/app/alerts" },
  classified: { label: "Open Classifieds", href: "/app/classifieds" },
  live: { label: "Watch live", href: "/app" },
  press_meet: { label: "Press meet", href: "/app" },
};

export function PostCard({
  post,
  onChange,
  onDelete,
  variant = "card",
  feedPosition,
  feedTotal,
}: {
  post: Post;
  onChange?: (next: Post) => void;
  onDelete?: (postId: string) => void;
  variant?: "card" | "story";
  feedPosition?: number;
  feedTotal?: number;
}) {
  const { token, locale, user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [commentOpen, setCommentOpen] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [commentsLoading, setCommentsLoading] = useState(false);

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
  const mediaList = useMemo(
    () =>
      post.mediaUrls?.length
        ? post.mediaUrls
        : post.mediaUrl
          ? [post.mediaUrl]
          : [],
    [post.mediaUrls, post.mediaUrl],
  );
  const isLive = post.type === "live" || post.type === "press_meet";
  const isVideoPost =
    post.type === "video" ||
    (isLive && !!mediaList[0] && isVideoUrl(mediaList[0])) ||
    (mediaList.length === 1 && isVideoUrl(mediaList[0]));
  const videoSrc = isVideoPost ? mediaList[0] : undefined;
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
  const typeLabel =
    post.type === "press_meet"
      ? isOnAirLive
        ? "● Press meet"
        : videoSrc
          ? "Press meet"
          : "Press meet ended"
      : post.type === "live" && isOnAirLive
        ? "● Live"
        : post.type === "live" && videoSrc
          ? "Live"
          : post.type === "live"
            ? post.sourceModule
              ? "Live soon"
              : "Live ended"
            : post.type;

  const coverStyle = useMemo(() => {
    if (videoSrc) {
      return { background: "var(--inverse-surface)" } as const;
    }
    if (mediaList.length === 1) {
      return {
        backgroundImage: `linear-gradient(180deg, rgba(8,20,24,0.15), rgba(8,20,24,0.72)), url(${mediaList[0]})`,
        backgroundSize: "cover",
        backgroundPosition: "center",
      } as const;
    }
    if (mediaList.length > 1) {
      return { background: "var(--inverse-surface)" } as const;
    }
    return {
      background: `linear-gradient(145deg, ${accent} 0%, var(--on-primary-container) 55%, var(--inverse-surface) 100%)`,
    } as const;
  }, [accent, mediaList, videoSrc]);

  const place = [post.location.village || post.location.mandal, post.location.district]
    .filter(Boolean)
    .join(", ");

  const summary =
    post.body.length > 420 ? `${post.body.slice(0, 417).trimEnd()}…` : post.body;

  const localMeta = [
    post.startsAt
      ? `Starts ${new Date(post.startsAt).toLocaleString(undefined, {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        })}`
      : null,
    post.venue ? `Venue · ${post.venue}` : null,
    post.salary ? `Pay · ${post.salary}` : null,
    post.civicStatus ? `Status · ${post.civicStatus.replace("_", " ")}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  async function requestJoin() {
    if (!token || busy || isHost) return;
    setBusy(true);
    setStatus("");
    try {
      const { request, message } = await api.requestJoinLive(token, post.id);
      onChange?.({
        ...post,
        myJoinStatus: request.status,
      });
      setStatus(message || "Join request sent");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Could not request join");
    } finally {
      setBusy(false);
    }
  }

  async function setLiked(wantLiked: boolean) {
    if (!token || busy) return;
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
      setStatus(err instanceof Error ? err.message : "Could not update like");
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
      setStatus("Comment posted");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Could not comment");
    } finally {
      setBusy(false);
    }
  }

  async function sharePost() {
    const result = await shareAkasavaniItem({
      module: "post",
      id: post.id,
      title: post.title,
      detail: post.body,
      district: post.location.district,
      mandal: post.location.mandal,
      place: place || post.location.district,
    });
    if (result === "shared" || result === "whatsapp") setStatus("Shared on WhatsApp");
    else if (result === "copied") setStatus("Copied district link");
    else if (result === "unavailable") setStatus("Share not available");
  }

  function tipAuthor() {
    const vpa = post.author?.upiVpa;
    if (!vpa) return;
    const payee = encodeURIComponent(post.author?.upiName || post.author?.name || "Akasavani");
    const note = encodeURIComponent(`Support ${post.author?.name || "local voice"} on Akasavani`);
    window.open(
      `upi://pay?pa=${encodeURIComponent(vpa)}&pn=${payee}&tn=${note}&cu=INR`,
      "_blank",
    );
    setStatus("Opening UPI…");
  }

  async function reportPost() {
    if (!token || busy || post.reportedByMe) return;
    setBusy(true);
    setStatus("");
    try {
      const location = await getDeviceLocation();
      const res = await api.reportPost(token, post.id, location);
      onChange?.({
        ...post,
        reportedByMe: true,
        reportedFrom: res.reportedFrom ?? post.reportedFrom ?? null,
        reportCount: (post.reportCount || 0) + (res.message?.includes("already") ? 0 : 1),
      });
      setStatus(res.message || "Reported");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Could not report");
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
      setStatus("Deleted");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Could not delete");
    } finally {
      setBusy(false);
    }
  }

  const actionBar = (
    <div className="post-actions" role="group" aria-label="Post actions">
      <button
        type="button"
        className={`post-icon-btn ${post.likedByMe ? "is-liked" : ""}`}
        onClick={() => void setLiked(true)}
        disabled={busy || !token || !!post.likedByMe}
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
        disabled={busy || !token || !post.likedByMe}
        aria-label={t(locale, "unlike")}
        title={t(locale, "unlike")}
      >
        <IconUnlike size={20} />
      </button>

      <button
        type="button"
        className={`post-icon-btn ${commentOpen ? "is-active" : ""}`}
        onClick={toggleComments}
        disabled={!token}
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
        onClick={() => void reportPost()}
        disabled={busy || !token || !!post.reportedByMe}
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
    <div className="w2-live-float-rail" role="group" aria-label="Live actions">
      <button
        type="button"
        className={`w2-live-float-btn is-like ${post.likedByMe ? "is-on" : ""}`}
        onClick={() => void setLiked(true)}
        disabled={busy || !token || !!post.likedByMe}
        aria-label={t(locale, "like")}
        title={t(locale, "like")}
      >
        <span className="w2-live-float-orb">
          <IconLike size={22} />
        </span>
        <em>{likeCount}</em>
      </button>

      <button
        type="button"
        className={`w2-live-float-btn is-unlike ${post.likedByMe ? "is-ready" : ""}`}
        onClick={() => void setLiked(false)}
        disabled={busy || !token || !post.likedByMe}
        aria-label={t(locale, "unlike")}
        title={t(locale, "unlike")}
      >
        <span className="w2-live-float-orb">
          <IconUnlike size={22} />
        </span>
      </button>

      <button
        type="button"
        className={`w2-live-float-btn is-comment ${commentOpen ? "is-on" : ""}`}
        onClick={toggleComments}
        disabled={!token}
        aria-expanded={commentOpen}
        aria-label={t(locale, "comment")}
        title={t(locale, "comment")}
      >
        <span className="w2-live-float-orb">
          <IconComment size={22} />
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
          <IconShare size={22} />
        </span>
      </button>

      <button
        type="button"
        className={`w2-live-float-btn is-flag ${post.reportedByMe ? "is-on" : ""}`}
        onClick={() => void reportPost()}
        disabled={busy || !token || !!post.reportedByMe}
        aria-label={t(locale, "report")}
        title={t(locale, "report")}
      >
        <span className="w2-live-float-orb">
          <IconReport size={22} />
        </span>
      </button>
    </div>
  );

  const deleteConfirm = (
    <ConfirmDialog
      open={confirmDelete}
      title={isOnAirLive ? "Delete live?" : "Delete post?"}
      message={
        isOnAirLive
          ? "This ends the live for viewers and removes it from Local feed."
          : "Remove this post from Local feed? This can’t be undone."
      }
      confirmLabel="Delete"
      cancelLabel="Cancel"
      busy={busy}
      onCancel={() => setConfirmDelete(false)}
      onConfirm={() => void confirmDeletePost()}
    />
  );

  const commentPanel = commentOpen && (
    <div className="w2-comments">
      <div className="w2-comments-head">
        <p className="w2-comments-title">
          {t(locale, "comment")}s · {commentCount}
        </p>
        <button type="button" className="w2-comments-close" onClick={() => setCommentOpen(false)}>
          ✕
        </button>
      </div>

      <div className="w2-comments-list">
        {commentsLoading && (
          <p className="w2-comments-empty">Loading comments…</p>
        )}
        {!commentsLoading && comments.length === 0 && (
          <p className="w2-comments-empty">Be the first to comment on this update.</p>
        )}
        {comments.map((c) => (
          <div key={c.id} className="w2-comment-item">
            <p className="w2-comment-author">{c.author?.name || "Neighbour"}</p>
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

      <form className="w2-comment-form" onSubmit={submitComment}>
        <input
          value={commentText}
          onChange={(e) => setCommentText(e.target.value)}
          placeholder={user ? `Write a comment as ${user.name.split(" ")[0]}…` : "Write a comment…"}
          maxLength={400}
          disabled={busy || !token}
          autoFocus
        />
        <Button type="submit" size="sm" disabled={busy || !commentText.trim() || !token}>
          Post
        </Button>
      </form>
    </div>
  );

  // Real live / press-meet broadcasts — full stage, not the post card grid
  if (variant === "story" && isLive && !isLocal) {
    const liveTitle =
      post.title?.trim() ||
      (post.type === "press_meet" ? "Press meet" : "Live from your area");
    return (
      <article
        className={`w2-live-card ${isOnAirLive ? "is-onair" : ""} ${videoSrc ? "has-replay" : ""} ${commentOpen ? "is-commenting" : ""}`}
      >
        <div className="w2-live-stage">
          {videoSrc && (
            <video
              className="w2-cover-video"
              src={videoSrc}
              controls
              playsInline
              preload="metadata"
            />
          )}
          {isOnAirLive && !videoSrc && (
            <LiveViewer
              postId={post.id}
              active
              hostPreview={isHost}
              joinAsGuest={!isHost && myJoin === "approved"}
              localLabel={user?.name?.split(" ")[0] || "You"}
            />
          )}
          {!isOnAirLive && !videoSrc && (
            <div className="w2-live-ended-stage">
              <span className="w2-live-ended-mark" aria-hidden />
              <p className="w2-live-ended-label">
                {post.type === "press_meet" ? "Press meet ended" : "Live ended"}
              </p>
            </div>
          )}

          <div className="w2-live-chrome-top">
            <span className={`w2-live-pill ${isOnAirLive ? "is-pulse" : ""}`}>
              {typeLabel}
            </span>
            <div className="w2-cover-top-right">
              {post.verifiedLocal && <span className="w2-verified">{t(locale, "verified")}</span>}
              {canDelete && (
                <button
                  type="button"
                  className="w2-cover-delete"
                  onClick={askDelete}
                  disabled={busy}
                  aria-label="Delete live"
                  title="Delete from feed"
                >
                  Delete
                </button>
              )}
            </div>
          </div>

          {liveFloatActions}

          <div className="w2-live-chrome-bottom">
            {!commentOpen ? (
              <>
                <p className="w2-live-host">{post.author?.name || "Reporter"}</p>
                <h3 className="w2-live-title">{liveTitle}</h3>
                {summary && <p className="w2-live-blurb">{summary}</p>}
                <p className="w2-live-meta">
                  {[place, joiners.length ? `Joined · ${joiners.map((j) => j.name).join(", ")}` : null]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </>
            ) : (
              commentPanel
            )}

            {isOnAirLive && token && !isHost && (
              <div className="w2-join-row">
                {myJoin === "approved" ? (
                  <Chip tone="success">On live with host — camera on</Chip>
                ) : myJoin === "pending" ? (
                  <Chip tone="tertiary">Join request pending</Chip>
                ) : myJoin === "rejected" ? (
                  <Button type="button" size="sm" variant="tonal" disabled={busy} onClick={() => void requestJoin()}>
                    Request again
                  </Button>
                ) : (
                  <Button type="button" size="sm" variant="primary" disabled={busy} onClick={() => void requestJoin()}>
                    Request to join
                  </Button>
                )}
              </div>
            )}
            {isOnAirLive && isHost && (post.joinPendingCount || 0) > 0 && (
              <p className="w2-status-inline w2-live-status">
                {post.joinPendingCount} join request{(post.joinPendingCount || 0) > 1 ? "s" : ""} — open ● Live to approve
              </p>
            )}
            {status && <p className="w2-status-inline w2-live-status">{status}</p>}
          </div>
        </div>
        {deleteConfirm}
      </article>
    );
  }

  if (variant === "story") {
    return (
      <article className={`w2-card w2-post-card ${commentOpen ? "is-commenting" : ""}`}>
        <div
          className={`w2-cover ${mediaList.length > 1 && !videoSrc ? "has-mosaic" : ""} ${videoSrc ? "has-video" : ""}`}
          style={coverStyle}
        >
          {videoSrc && (
            <video
              className="w2-cover-video"
              src={videoSrc}
              controls
              playsInline
              preload="metadata"
            />
          )}
          {mediaList.length > 1 && !videoSrc && (
            <div className="w2-cover-mosaic">
              <MediaGallery urls={mediaList} />
            </div>
          )}
          <div className="w2-cover-top">
            <span className="w2-type" style={{ background: accent }}>
              {typeLabel}
            </span>
            <div className="w2-cover-top-right">
              {post.verifiedLocal && <span className="w2-verified">{t(locale, "verified")}</span>}
              {canDelete && (
                <button
                  type="button"
                  className="w2-cover-delete"
                  onClick={askDelete}
                  disabled={busy}
                  aria-label="Delete post"
                  title="Delete from feed"
                >
                  Delete
                </button>
              )}
            </div>
          </div>
          <div className="w2-cover-bottom">
            <p className="w2-source">
              {post.author?.name || "Citizen"}
              {(() => {
                const badge = trustBadgeLabel({
                  verified: post.author?.verified,
                  trustScore: post.author?.trustScore,
                });
                if (badge.kind === "new" && !post.author?.verified) return null;
                return (
                  <span
                    className={`w2-reporter-badge w2-reporter-badge--${badge.kind}`}
                    title={badge.title}
                  >
                    {badge.kind === "verified" ? "✓ " : ""}
                    {badge.label}
                  </span>
                );
              })()}
            </p>
            <p className="w2-place">{place}</p>
            {post.author?.upiVpa ? (
              <button type="button" className="w2-tip-btn" onClick={tipAuthor}>
                Tip via UPI
              </button>
            ) : null}
          </div>
        </div>

        <div className="w2-body">
          {!commentOpen ? (
            <>
              <h3 className="w2-title">{post.title}</h3>
              {localMeta && <p className="w2-local-meta">{localMeta}</p>}
              <p className="w2-summary">{summary}</p>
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
                  <p className="w2-feed-count" aria-label={`${feedPosition} out of ${feedTotal}`}>
                    <strong>{feedPosition}</strong>
                    <span>out of</span>
                    <strong>{feedTotal}</strong>
                    {viewCount > 0 && !isLocal ? (
                      <span className="w2-feed-views" title="Views">
                        · {viewCount} view{viewCount === 1 ? "" : "s"}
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
                href={post.href || LOCAL_CTA[post.type]?.href || "/app"}
                className="w2-local-link"
              >
                {LOCAL_CTA[post.type]?.label || "Open"} →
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
      </article>
    );
  }

  return (
    <article className="glass card fade-up">
      <div className="panel-head !mb-1">
        <div className="action-row min-w-0">
          <strong className="text-[length:var(--fs-md)] text-[var(--text)]">
            {post.author?.name || "Citizen"}
          </strong>
          {post.verifiedLocal && <Chip tone="success">{t(locale, "verified")}</Chip>}
          <Chip tone="primary" className="uppercase tracking-wide">
            {post.type}
          </Chip>
          {canDelete && (
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={askDelete}>
              Delete
            </Button>
          )}
        </div>
      </div>
      <p className="meta !mt-0">
        {place} · {new Date(post.createdAt).toLocaleString()}
      </p>
      <h3 className="card-title mt-2.5">{post.title}</h3>
      <p className="body-text !mt-2 whitespace-pre-wrap">{post.body}</p>
      {videoSrc && (
        <video
          className="mt-3 w-full rounded-[var(--radius-md)]"
          src={videoSrc}
          controls
          playsInline
          preload="metadata"
        />
      )}
      {!videoSrc && mediaList.length > 0 && (
        <div className="mt-3">
          <MediaGallery urls={mediaList} />
        </div>
      )}

      {post.likedByMe && post.likedFrom?.label && (
        <Banner tone="success" className="mt-3" title="Your like">
          Sent from {post.likedFrom.label}
        </Banner>
      )}

      <div className="mt-3">
        {actionBar}
        {commentPanel}
      </div>
      {status && <p className="meta mt-2">{status}</p>}
      {deleteConfirm}
    </article>
  );
}
