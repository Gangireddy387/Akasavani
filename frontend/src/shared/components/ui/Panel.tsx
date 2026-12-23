"use client";

import type { FormEventHandler, ReactNode } from "react";

type PanelTag = "section" | "article" | "div" | "form";

export function Panel({
  children,
  className = "",
  id,
  as: Tag = "section",
  onSubmit,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
  as?: PanelTag;
  onSubmit?: FormEventHandler<HTMLFormElement>;
}) {
  const cls = `glass rounded-[var(--radius-xl)] p-[var(--space-panel)] ${className}`;
  if (Tag === "form") {
    return (
      <form id={id} className={cls} onSubmit={onSubmit}>
        {children}
      </form>
    );
  }

  return (
    <Tag id={id} className={cls}>
      {children}
    </Tag>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
  toolbar,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** Search / filters live in the same panel — avoids stacked glass cards */
  toolbar?: ReactNode;
}) {
  return (
    <Panel className={`page-header ${toolbar ? "page-header-board" : ""}`}>
      <div className="page-header-top flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="page-title">{title}</h1>
          {subtitle && <p className="page-sub">{subtitle}</p>}
        </div>
        {actions && <div className="action-row shrink-0">{actions}</div>}
      </div>
      {toolbar ? <div className="page-header-toolbar">{toolbar}</div> : null}
    </Panel>
  );
}

export function Card({
  children,
  className = "",
  itemId,
}: {
  children: ReactNode;
  className?: string;
  itemId?: string;
}) {
  return (
    <article
      className={`glass rounded-[var(--radius-lg)] p-[var(--space-card)] ${className}`}
      data-item-id={itemId}
    >
      {children}
    </article>
  );
}
