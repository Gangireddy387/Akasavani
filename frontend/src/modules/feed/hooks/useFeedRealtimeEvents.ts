import { useEffect, useRef, type MutableRefObject } from "react";
import type { LiveJoinRequest, LiveSession, Post } from "@/shared/services/api-client";
import { dedupePostsById } from "../utils/feedHelpers";

type Options = {
  userId?: string;
  /** When set, local-service items (jobs, events, …) from other districts are skipped. */
  district?: string | null;
  onAirPostIdRef: MutableRefObject<string | null>;
  setPosts: React.Dispatch<React.SetStateAction<Post[]>>;
  setJoinRequests: React.Dispatch<React.SetStateAction<LiveJoinRequest[]>>;
  setMySessions: React.Dispatch<React.SetStateAction<LiveSession[]>>;
  setScheduleStatus: React.Dispatch<React.SetStateAction<string>>;
  scrollFeedToStart: () => void;
};

export function useFeedRealtimeEvents({
  userId,
  district,
  onAirPostIdRef,
  setPosts,
  setJoinRequests,
  setMySessions,
  setScheduleStatus,
  scrollFeedToStart,
}: Options) {
  const districtRef = useRef(district);
  districtRef.current = district;

  useEffect(() => {
    function outsideDistrict(post: Post) {
      const want = districtRef.current?.trim().toLowerCase();
      if (!want || !post.id.includes(":")) return false;
      return (post.location?.district || "").trim().toLowerCase() !== want;
    }
    function onLiveStatus(e: Event) {
      const session = (e as CustomEvent<LiveSession>).detail;
      if (!session?.id) return;
      setMySessions((prev) => {
        const next = [session, ...prev.filter((s) => s.id !== session.id)];
        return next.sort((a, b) => +new Date(b.scheduledAt) - +new Date(a.scheduledAt));
      });
      if (session.status === "approved") {
        setScheduleStatus(
          `${session.kind === "press_meet" ? "Press meet" : "Live"} approved — you can go live near the scheduled time.`,
        );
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
              userId === request.requesterId ? request.status : p.myJoinStatus,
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
      if (!post?.id || outsideDistrict(post)) return;
      setPosts((prev) =>
        dedupePostsById([{ ...post, sourceModule: post.sourceModule || "post" }, ...prev]),
      );
      if (post.type === "live" || post.type === "press_meet") {
        scrollFeedToStart();
      }
    }
    function onPostUpdated(e: Event) {
      const post = (e as CustomEvent<Post>).detail;
      if (!post?.id) return;
      setPosts((prev) => {
        const exists = prev.some((p) => p.id === post.id);
        if (!exists) {
          return outsideDistrict(post) ? prev : dedupePostsById([post, ...prev]);
        }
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
              String(userId) === String(detail.userId) ? detail.liked : p.likedByMe,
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- match FeedPage: re-bind on user change only
  }, [userId]);
}