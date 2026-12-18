"use client";

import type { ReactNode } from "react";
import { Banner, Button, PageHeader, Toast } from "@/shared/components/ui";

type ServiceBoardPageProps = {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  toolbar?: ReactNode;
  error?: string;
  errorTitle?: ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
  status?: string;
  onStatusDismiss?: () => void;
  className?: string;
  children: ReactNode;
};

/** Shared chrome for Jobs / Events / Classifieds and other service boards. */
export function ServiceBoardPage({
  title,
  subtitle,
  actions,
  toolbar,
  error,
  errorTitle,
  onRetry,
  retryLabel = "Retry",
  status,
  onStatusDismiss,
  className = "",
  children,
}: ServiceBoardPageProps) {
  return (
    <div className={`page-stack service-board ${className}`.trim()}>
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={actions}
        toolbar={toolbar}
      />

      {error && (
        <Banner tone="danger" size="sm" title={errorTitle ?? title}>
          <div className="flex flex-wrap items-center gap-2">
            <span>{error}</span>
            {onRetry && (
              <Button type="button" size="sm" variant="ghost" onClick={onRetry}>
                {retryLabel}
              </Button>
            )}
          </div>
        </Banner>
      )}
      {status && (
        <Toast tone="success" onClose={onStatusDismiss}>
          {status}
        </Toast>
      )}

      {children}
    </div>
  );
}