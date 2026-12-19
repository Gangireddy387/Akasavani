"use client";

import Link from "next/link";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { EmptyState } from "@/shared/components/ui";
import { Button } from "@/shared/components/ui";

export function MissingDistrictPrompt({ locale }: { locale: Locale }) {
  return (
    <EmptyState
      title={t(locale, "needDistrictTitle")}
      description={t(locale, "needDistrictHint")}
      action={
        <Link href="/app/profile">
          <Button type="button" size="sm">
            {t(locale, "setDistrict")}
          </Button>
        </Link>
      }
    />
  );
}
