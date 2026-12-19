"use client";

import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { Button } from "./Button";

export function LoadMoreBar({
  hasMore,
  loading,
  onLoadMore,
  locale,
}: {
  hasMore: boolean;
  loading: boolean;
  onLoadMore: () => void;
  locale: Locale;
}) {
  if (!hasMore) return null;
  return (
    <div className="load-more-bar">
      <Button type="button" size="sm" variant="ghost" disabled={loading} onClick={onLoadMore}>
        {loading ? t(locale, "loading") : t(locale, "loadMore")}
      </Button>
    </div>
  );
}
