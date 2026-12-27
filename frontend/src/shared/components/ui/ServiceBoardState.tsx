"use client";

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Card } from "./Panel";
import { EmptyState } from "./EmptyState";
import { Skeleton } from "./Skeleton";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";

type BoardVariant = "grid" | "list";

/** Compact, shared loading chrome for Local Services boards. */
export function ServiceBoardSkeleton({
  variant = "grid",
  count = variant === "grid" ? 3 : 4,
  className = "",
}: {
  variant?: BoardVariant;
  count?: number;
  className?: string;
}) {
  const { locale } = useAuth();
  if (variant === "list") {
    return (
      <div
        className={`service-board-skel-list ${className}`}
        aria-busy
        aria-label={t(locale, "loading")}
      >
        {Array.from({ length: count }).map((_, i) => (
          <div key={i} className="service-board-skel-row">
            <Skeleton className="service-board-skel-bar h-3 w-1/4" />
            <Skeleton className="service-board-skel-bar mt-2 h-4 w-3/4" />
            <Skeleton className="service-board-skel-bar mt-2 h-3 w-full" />
            <Skeleton className="service-board-skel-bar mt-1.5 h-3 w-2/3" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      className={`card-grid cols-3 service-board-grid ${className}`}
      aria-busy
      aria-label={t(locale, "loading")}
    >
      {Array.from({ length: count }).map((_, i) => (
        <Card key={i} className="service-board-card service-board-skel">
          <Skeleton className="service-board-skel-media h-24 w-full" />
          <div className="service-board-skel-body">
            <Skeleton className="service-board-skel-bar h-4 w-3/4" />
            <Skeleton className="service-board-skel-bar mt-2 h-3 w-1/2" />
            <Skeleton lines={2} className="service-board-skel-bar mt-2" />
          </div>
        </Card>
      ))}
    </div>
  );
}

/** Shared empty chrome — same dashed panel + action slot across Local Services. */
function ServiceBoardEmpty({
  title,
  description,
  action,
  icon,
  className = "",
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  icon?: LucideIcon;
  className?: string;
}) {
  return (
    <EmptyState
      className={`service-board-empty ${className}`}
      title={title}
      description={description}
      action={action}
      icon={icon}
    />
  );
}

/**
 * Loading → empty → content switch used by Jobs / Events / Civic / Alerts / Classifieds.
 */
export function ServiceBoardBody({
  loading,
  isEmpty,
  emptyTitle,
  emptyDescription,
  emptyAction,
  emptyIcon,
  variant = "grid",
  skeletonCount,
  children,
}: {
  loading: boolean;
  isEmpty: boolean;
  emptyTitle: ReactNode;
  emptyDescription?: ReactNode;
  emptyAction?: ReactNode;
  emptyIcon?: LucideIcon;
  variant?: BoardVariant;
  skeletonCount?: number;
  children: ReactNode;
}) {
  if (loading) {
    return <ServiceBoardSkeleton variant={variant} count={skeletonCount} />;
  }
  if (isEmpty) {
    return (
      <ServiceBoardEmpty
        title={emptyTitle}
        description={emptyDescription}
        action={emptyAction}
        icon={emptyIcon}
      />
    );
  }
  return <>{children}</>;
}
