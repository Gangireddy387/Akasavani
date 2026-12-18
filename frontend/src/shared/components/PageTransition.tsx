"use client";

import { usePathname } from "next/navigation";
import * as React from "react";
import type { ReactNode } from "react";

type ViewTransitionProps = {
  children?: ReactNode;
  name?: string;
  share?: string;
  enter?: string;
  exit?: string;
  default?: string;
};

type ViewTransitionComponent = React.ComponentType<ViewTransitionProps>;

function resolveViewTransition(): ViewTransitionComponent | undefined {
  const reactExports = React as unknown as Record<
    string,
    ViewTransitionComponent | undefined
  >;
  return reactExports.ViewTransition ?? reactExports.unstable_ViewTransition;
}

/**
 * Short crossfade on route change — kept snappy so Local Services feels instant.
 * Renders children directly when View Transitions are unavailable.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const ViewTransition = resolveViewTransition();

  const body = (
    <div className="page-transition" data-route={pathname}>
      {children}
    </div>
  );

  if (!ViewTransition) return body;

  return (
    <ViewTransition
      key={pathname}
      name="app-page"
      share="page-crossfade"
      enter="page-crossfade"
      exit="page-crossfade"
      default="none"
    >
      {body}
    </ViewTransition>
  );
}
