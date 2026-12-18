"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t, type DictKey } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { IconLogout } from "@/shared/components/NavIcons";
import {
  canInstantLive,
  canManageReporters,
  canPublishFeed,
  roleLabel,
} from "@/shared/utils/roles";
import { ICON_SM } from "@/shared/appearance/icons";
import { BrandLogo } from "@/shared/components/BrandLogo";
import { BrandWordmark } from "@/shared/components/BrandWordmark";
import { BottomNavIcon } from "@/shared/components/BottomNavIcon";
import { PageTransition } from "@/shared/components/PageTransition";
import { useRealtime } from "@/shared/providers/RealtimeProvider";

type NavGlyph =
  | "feed"
  | "messages"
  | "circles"
  | "radio"
  | "jobs"
  | "events"
  | "civic"
  | "admin"
  | "studio"
  | "profile";

type NavTab = {
  href: string;
  key: DictKey;
  short: string;
  glyph: NavGlyph;
};

const discoverTabs: NavTab[] = [
  { href: "/app", key: "feed", short: "Feed", glyph: "feed" },
  { href: "/app/messages", key: "messages", short: "Chat", glyph: "messages" },
  { href: "/app/circles", key: "circles", short: "Circles", glyph: "circles" },
  { href: "/app/radio", key: "radio", short: "Radio", glyph: "radio" },
];

const serviceTabs: NavTab[] = [
  { href: "/app/jobs", key: "jobs", short: "Jobs", glyph: "jobs" },
  { href: "/app/events", key: "events", short: "Events", glyph: "events" },
  { href: "/app/civic", key: "civic", short: "Civic", glyph: "civic" },
];

const radioTab: NavTab = {
  href: "/app/radio",
  key: "radio",
  short: "Radio",
  glyph: "radio",
};

const manageTabs: NavTab[] = [
  { href: "/app/admin#jobs", key: "adminJobs", short: "Jobs", glyph: "jobs" },
  { href: "/app/admin#broadcasts", key: "adminBroadcasts", short: "Live", glyph: "events" },
  { href: "/app/admin#reports", key: "adminReports", short: "Reports", glyph: "admin" },
  { href: "/app/admin#members", key: "adminMembers", short: "Add", glyph: "studio" },
  { href: "/app/admin#team", key: "adminTeam", short: "Team", glyph: "profile" },
];

const manageTab: NavTab = {
  href: "/app/admin",
  key: "manage",
  short: "Admin",
  glyph: "admin",
};

const profileTab: NavTab = {
  href: "/app/profile",
  key: "profile",
  short: "Me",
  glyph: "profile",
};

function pathOnly(href: string) {
  return href.split("#")[0] || href;
}

function hashOnly(href: string) {
  const i = href.indexOf("#");
  return i >= 0 ? href.slice(i + 1) : "";
}

function isActivePath(pathname: string, href: string, hash = "") {
  const base = pathOnly(href);
  const targetHash = hashOnly(href);
  if (base === "/app") return pathname === "/app" && !targetHash;
  const pathMatch = pathname === base || pathname.startsWith(`${base}/`);
  if (!pathMatch) return false;
  if (!targetHash) return true;
  return (hash || "jobs") === targetHash;
}

function NavItems({
  tabs,
  pathname,
  hash,
  locale,
}: {
  tabs: NavTab[];
  pathname: string;
  hash?: string;
  locale: Locale;
  size?: number;
}) {
  return (
    <>
      {tabs.map((tab) => {
        const active = isActivePath(pathname, tab.href, hash);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`nav-link ${active ? "is-active" : ""}`}
          >
            <span className="nav-icon">
              <BottomNavIcon name={tab.glyph} active={active} />
            </span>
            <span className="nav-link-text">{t(locale, tab.key)}</span>
          </Link>
        );
      })}
    </>
  );
}

function SideGroup({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="side-nav-group">
      <p className="side-nav-label">{label}</p>
      <nav className="side-nav-list" aria-label={label}>
        {children}
      </nav>
    </div>
  );
}

function pageContext(pathname: string, locale: Locale, hash: string): string {
  if (pathname.startsWith("/app/admin")) {
    const section = manageTabs.find((tab) => hashOnly(tab.href) === (hash || "jobs"));
    return section ? t(locale, section.key) : t(locale, "manage");
  }
  if (pathname.startsWith("/app/messages")) return t(locale, "messages");
  if (pathname.startsWith("/app/circles")) return t(locale, "circles");
  if (pathname.startsWith("/app/jobs")) return t(locale, "jobs");
  if (pathname.startsWith("/app/events")) return t(locale, "events");
  if (pathname.startsWith("/app/civic")) return t(locale, "civic");
  if (pathname.startsWith("/app/radio")) return t(locale, "radio");
  if (pathname.startsWith("/app/profile")) return t(locale, "profile");
  return t(locale, "feed");
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { locale, user, logout } = useAuth();
  const { connected } = useRealtime();
  const [hash, setHash] = useState("");
  const showBack = pathname !== "/app";
  const isAdmin = canManageReporters(user);
  const canPost = canPublishFeed(user);
  const showInstantLive = canInstantLive(user);
  const onFeed = pathname === "/app";
  const placeDetail = [
    user?.location.village,
    user?.location.mandal,
    user?.location.district,
  ]
    .filter(Boolean)
    .filter((part, i, arr) => arr.indexOf(part) === i)
    .join(" · ");
  const contextLabel = pageContext(pathname, locale, hash);
  const userRole = roleLabel(user?.role);

  function openComposePost() {
    if (!onFeed) {
      router.push("/app");
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent("akasavani-compose-post"));
      }, 80);
      return;
    }
    window.dispatchEvent(new CustomEvent("akasavani-compose-post"));
  }

  function openComposeLive() {
    if (!onFeed) {
      router.push("/app");
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent("akasavani-compose-live"));
      }, 80);
      return;
    }
    window.dispatchEvent(new CustomEvent("akasavani-compose-live"));
  }

  const mobileTabs: NavTab[] = isAdmin
    ? [discoverTabs[0], discoverTabs[1], radioTab, manageTab, profileTab]
    : [discoverTabs[0], discoverTabs[1], radioTab, serviceTabs[2], profileTab];

  useEffect(() => {
    function syncHash() {
      setHash(typeof window !== "undefined" ? window.location.hash.replace(/^#/, "") : "");
    }
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, [pathname]);

  return (
    <div className="app-shell">
      <div className="app-shell-atmosphere" aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="app-shell-sky"
          src="/brand/auth-sky.jpg"
          alt=""
          width={1600}
          height={900}
        />
        <span className="app-shell-orb app-shell-orb--a" />
        <span className="app-shell-orb app-shell-orb--b" />
        <span className="app-shell-wash" />
        <div className="app-shell-watermark">
          <BrandLogo className="app-shell-watermark-logo" title="" />
          <p className="app-shell-watermark-name">Akasavani</p>
          <p className="app-shell-watermark-tag">Local voices across India</p>
          <p className="app-shell-watermark-credit">
            Developed by: Gangireddy Yerrmreddy
          </p>
        </div>
      </div>
      <header className="glass app-header">
        <div className="app-header-top">
          <div className="app-header-left">
            {showBack && (
              <button
                type="button"
                className="nav-back"
                aria-label="Back"
                onClick={() => {
                  if (typeof window !== "undefined" && window.history.length > 1) {
                    router.back();
                  } else {
                    router.push("/app");
                  }
                }}
              >
                ←
              </button>
            )}
            <div className="app-header-brand-block">
              <Link href="/app" className="app-brand">
                <BrandWordmark locale={locale} />
              </Link>
              <p className="app-header-tagline">{t(locale, "tagline")}</p>
            </div>
          </div>

          <div className="app-header-right">
            {user && canPost && (
              <div className="app-header-publish" aria-label="Publish">
                {showInstantLive && (
                  <button
                    type="button"
                    className="header-publish-btn is-live"
                    onClick={openComposeLive}
                    aria-label="Go live"
                    title="Go live"
                  >
                    ● Live
                  </button>
                )}
                <button
                  type="button"
                  className="header-publish-btn is-post"
                  onClick={openComposePost}
                  aria-label="Compose post"
                  title="New post"
                >
                  + Post
                </button>
              </div>
            )}

            {user && (
              <>
                <Link
                  href="/app/profile"
                  className="app-header-user"
                  title={`${user.name} · ${userRole}`}
                >
                  <span className="app-header-avatar" aria-hidden>
                    {(user.name || "?").trim().charAt(0).toUpperCase()}
                  </span>
                  <span className="app-header-user-text">
                    <span className="app-header-user-name">{user.name}</span>
                    <span className="app-header-user-meta">
                      {userRole}
                      {user.verified ? " · Verified local" : ""}
                    </span>
                  </span>
                </Link>

                <button
                  type="button"
                  className="header-logout"
                  aria-label={t(locale, "logout")}
                  title={t(locale, "logout")}
                  onClick={() => {
                    logout();
                    router.replace("/");
                  }}
                >
                  <IconLogout size={ICON_SM} />
                  <span className="header-logout-label">{t(locale, "logout")}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {user && (
          <div className="app-header-meta">
            <div className="app-header-meta-page">
              <span className="app-header-meta-label">Now viewing</span>
              <strong>{contextLabel}</strong>
            </div>

            <div className="app-header-meta-place" title={placeDetail}>
              <span className="app-header-meta-label">Your area</span>
              <div className="app-header-place-parts">
                {user.location.village && (
                  <span>
                    <em>Village</em> {user.location.village}
                  </span>
                )}
                {user.location.mandal && (
                  <span>
                    <em>Mandal</em> {user.location.mandal}
                  </span>
                )}
                {user.location.district && (
                  <span>
                    <em>District</em> {user.location.district}
                  </span>
                )}
              </div>
            </div>

            <div
              className={`app-header-live ${connected ? "is-live" : "is-offline"}`}
              title={connected ? "Realtime updates on" : "Reconnecting…"}
            >
              <span className="app-header-live-dot" aria-hidden />
              <span className="app-header-live-label">
                {connected ? "Online" : "Offline"}
              </span>
            </div>
          </div>
        )}
      </header>

      <div className="app-layout">
        <aside className="glass side-nav hidden md:flex" aria-label="Primary">
          <div className="side-nav-head">
            <p className="side-nav-label">{t(locale, "browse")}</p>
          </div>

          <nav className="side-nav-list" aria-label={t(locale, "browse")}>
            <NavItems tabs={discoverTabs} pathname={pathname} locale={locale} />
          </nav>

          <SideGroup label={t(locale, "services")}>
            <NavItems tabs={serviceTabs} pathname={pathname} locale={locale} />
          </SideGroup>

          {isAdmin && (
            <SideGroup label={t(locale, "manage")}>
              <NavItems
                tabs={manageTabs}
                pathname={pathname}
                hash={hash}
                locale={locale}
              />
            </SideGroup>
          )}

          <SideGroup label={t(locale, "account")}>
            <NavItems tabs={[profileTab]} pathname={pathname} locale={locale} />
          </SideGroup>

          <Link href="/app/civic" className="side-nav-cta">
            {t(locale, "reportIssue")}
          </Link>
        </aside>

        <main className="app-main">
          <PageTransition>{children}</PageTransition>
        </main>
      </div>

      <nav className="bottom-nav" aria-label="Primary">
        {mobileTabs.map((tab) => {
          const active = isActivePath(pathname, tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={active ? "is-active" : ""}
            >
              <BottomNavIcon name={tab.glyph} active={active} />
              <span className="nav-full truncate px-0.5">{t(locale, tab.key)}</span>
              <span className="nav-short truncate px-0.5">{tab.short}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
