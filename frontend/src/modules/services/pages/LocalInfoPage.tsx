"use client";

import "@/styles/07-chat.css";
import "@/styles/09-misc.css";

import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { PageHeader } from "@/shared/components/ui";
import { LocalTodayCards } from "../components/LocalTodayCards";

export default function LocalInfoPage({ kind }: { kind: "weather" | "mandi" }) {
  const { locale } = useAuth();
  return (
    <div className="page-stack service-board local-info-page">
      <PageHeader
        title={t(locale, kind === "weather" ? "weatherTitle" : "mandiTitle")}
        subtitle={t(locale, kind === "weather" ? "weatherHint" : "mandiHint")}
      />
      <LocalTodayCards only={kind} />
    </div>
  );
}
