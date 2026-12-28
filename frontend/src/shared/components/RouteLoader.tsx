"use client";

import { Skeleton } from "@/shared/components/ui/Skeleton";
import { ServiceBoardSkeleton } from "@/shared/components/ui/ServiceBoardState";

type SkeletonKind = "feed" | "board" | "list" | "chat" | "profile" | "page";

function kindFromHref(href?: string | null): SkeletonKind {
  const path = (href || "").split("#")[0];
  if (!path || path === "/app") return "feed";
  if (
    path.startsWith("/app/jobs") ||
    path.startsWith("/app/events") ||
    path.startsWith("/app/civic") ||
    path.startsWith("/app/alerts") ||
    path.startsWith("/app/classifieds") ||
    path.startsWith("/app/weather") ||
    path.startsWith("/app/mandi") ||
    path.startsWith("/app/radio")
  ) {
    return "board";
  }
  if (path.startsWith("/app/messages")) return "chat";
  if (path.startsWith("/app/circles") || path.startsWith("/app/admin")) return "list";
  if (path.startsWith("/app/profile")) return "profile";
  return "page";
}

function FeedSkeleton() {
  return (
    <div className="route-skel-feed">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="route-skel-post">
          <div className="route-skel-post-head">
            <Skeleton className="route-skel-avatar" />
            <div className="route-skel-post-meta">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="mt-1.5 h-3 w-20" />
            </div>
          </div>
          <Skeleton lines={2} className="mt-3" />
          <Skeleton className="route-skel-media mt-3" />
          <div className="route-skel-actions">
            <Skeleton className="h-8 w-16" />
            <Skeleton className="h-8 w-16" />
            <Skeleton className="h-8 w-16" />
          </div>
        </div>
      ))}
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="route-skel-list">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="route-skel-list-row">
          <Skeleton className="route-skel-avatar" />
          <div className="min-w-0 flex-1">
            <Skeleton className="h-3.5 w-2/5" />
            <Skeleton className="mt-2 h-3 w-4/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

function ChatSkeleton() {
  return (
    <div className="route-skel-chat">
      <div className="route-skel-chat-aside">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="route-skel-list-row">
            <Skeleton className="route-skel-avatar" />
            <div className="min-w-0 flex-1">
              <Skeleton className="h-3.5 w-1/2" />
              <Skeleton className="mt-1.5 h-3 w-3/4" />
            </div>
          </div>
        ))}
      </div>
      <div className="route-skel-chat-main">
        <Skeleton className="h-4 w-32" />
        <div className="route-skel-chat-bubbles">
          <Skeleton className="route-skel-bubble is-left" />
          <Skeleton className="route-skel-bubble is-right" />
          <Skeleton className="route-skel-bubble is-left short" />
        </div>
      </div>
    </div>
  );
}

function ProfileSkeleton() {
  return (
    <div className="route-skel-profile">
      <div className="route-skel-profile-hero">
        <Skeleton className="route-skel-avatar lg" />
        <div className="min-w-0 flex-1">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="mt-2 h-3 w-28" />
          <Skeleton className="mt-3 h-3 w-3/4" />
        </div>
      </div>
      <div className="route-skel-profile-grid">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="route-skel-field">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="mt-2 h-10 w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

function PageBodySkeleton({ kind }: { kind: SkeletonKind }) {
  if (kind === "feed") return <FeedSkeleton />;
  if (kind === "board") return <ServiceBoardSkeleton variant="grid" count={3} />;
  if (kind === "list") return <ListSkeleton />;
  if (kind === "chat") return <ChatSkeleton />;
  if (kind === "profile") return <ProfileSkeleton />;
  return <ListSkeleton />;
}

/** Route transition chrome — page-shaped skeleton instead of a spinner. */
export function RouteLoader({
  title,
  href,
}: {
  title?: string;
  copy?: string;
  href?: string | null;
}) {
  const kind = kindFromHref(href);

  return (
    <div className="route-skel page-stack" role="status" aria-live="polite" aria-busy>
      <div className="route-skel-header">
        <div className="min-w-0 flex-1">
          <Skeleton className="h-3 w-16" />
          <Skeleton className={`mt-2 h-6 ${title ? "w-36" : "w-28"}`} />
          {title ? <span className="sr-only">{title}</span> : null}
        </div>
        <Skeleton className="h-9 w-24" />
      </div>
      <PageBodySkeleton kind={kind} />
    </div>
  );
}
