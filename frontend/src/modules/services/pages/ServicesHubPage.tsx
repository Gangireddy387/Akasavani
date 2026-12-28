"use client";

import "@/styles/07-chat.css";
import "@/styles/09-misc.css";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t, type DictKey } from "@/shared/i18n/translations";
import { BottomNavIcon } from "@/shared/components/BottomNavIcon";
import { PageHeader } from "@/shared/components/ui";
import { isGuestPath } from "@/shared/guest/guestRoutes";

const SERVICES: {
  href: string;
  key: DictKey;
  hint: DictKey;
  glyph: "jobs" | "events" | "civic" | "alerts" | "classifieds" | "radio";
}[] = [
  { href: "/app/jobs", key: "jobs", hint: "jobsHint", glyph: "jobs" },
  { href: "/app/events", key: "events", hint: "eventsHint", glyph: "events" },
  { href: "/app/civic", key: "civic", hint: "civicHint", glyph: "civic" },
  { href: "/app/alerts", key: "alerts", hint: "alertsHint", glyph: "alerts" },
  {
    href: "/app/classifieds",
    key: "classifieds",
    hint: "classifiedsHint",
    glyph: "classifieds",
  },
  {
    href: "/app/radio",
    key: "radio",
    hint: "radioSubtitle",
    glyph: "radio",
  },
];

export default function ServicesHubPage() {
  const { locale, user, place: area } = useAuth();
  const place = area?.district || "";
  const services = user ? SERVICES : SERVICES.filter((service) => isGuestPath(service.href));

  return (
    <div className="page-stack service-board services-hub">
      <PageHeader
        title={t(locale, "services")}
        subtitle={t(locale, "servicesHint")}
        toolbar={
          <div className="services-hub-list" role="list">
            {services.map((service) => (
              <Link
                key={service.href}
                href={service.href}
                className="services-hub-row"
                role="listitem"
                prefetch
              >
                <span className={`services-hub-icon is-${service.glyph}`} aria-hidden>
                  <BottomNavIcon name={service.glyph} />
                </span>
                <span className="services-hub-copy">
                  <strong>{t(locale, service.key)}</strong>
                  <em>{t(locale, service.hint)}</em>
                </span>
                <span className="services-hub-arrow" aria-hidden>
                  <ChevronRight size={20} strokeWidth={2} />
                </span>
              </Link>
            ))}
            {place ? (
              <p className="meta service-board-count services-hub-count">
                {place}
              </p>
            ) : null}
          </div>
        }
      />
    </div>
  );
}
