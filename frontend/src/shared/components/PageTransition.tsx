"use client";

import { usePathname } from "next/navigation";
import * as React from "react";
import type { ReactNode } from "react";

type ViewTransitionComponent = typeof React.ViewTransition;

/** Next 15 experimental channel still ships `unstable_ViewTransition`. */
const ViewTransition = (
  (React as { unstable_ViewTransition?: ViewTransitionComponent })
    .unstable_ViewTransition ?? React.ViewTransition
) as ViewTransitionComponent;

/**
 * Crossfade page content on route change via the View Transitions API.
 * Avoids remounting at opacity 0 (that caused the blank flicker).
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <ViewTransition
      key={pathname}
      name="app-page"
      share="page-crossfade"
      enter="page-crossfade"
      exit="page-crossfade"
      default="none"
    >
      <div className="page-transition">{children}</div>
    </ViewTransition>
  );
}
