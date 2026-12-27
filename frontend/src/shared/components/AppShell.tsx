"use client";

import "@/styles/09-misc.css";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { startTransition, useEffect, useState } from "react";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t, tf, type DictKey } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { IconLogout } from "@/shared/components/NavIcons";
import {
  canInstantLive,
  canManageReporters,
  canPublishFeed,
  roleLabel,
} from "@/shared/utils/roles";
import { ICON_SM } from "@/shared/appearance/icons";
import { trustBadgeLabel } from "@/shared/utils/trustBadge";
import { BrandLogo } from "@/shared/components/BrandLogo";
import { BrandWordmark } from "@/shared/components/BrandWordmark";
import { BottomNavIcon } from "@/shared/components/BottomNavIcon";
import { NotificationCenter } from "@/shared/components/NotificationCenter";
import { OnboardingGuide } from "@/shared/components/OnboardingGuide";
import { PageTransition } from "@/shared/components/PageTransition";
import { RouteLoader } from "@/shared/components/RouteLoader";
import { useRealtime } from "@/shared/providers/RealtimeProvider";
import { useChatUnread } from "@/shared/chat/chatUnread";
import { ADMIN_TABS } from "@/modules/admin/adminTabs";
import { backToHub, openHashOnSamePage } from "@/shared/utils/samePageHash";

const PREFETCH_ROUTES = [
  "/app",
  "/app/messages",
  "/app/circles",
  "/app/radio",
  "/app/services",
  "/app/jobs",
  "/app/events",
  "/app/civic",
  "/app/alerts",
  "/app/classifieds",
  "/app/admin",
  "/app/profile",
];

const SERVICE_PATHS = [
  "/app/services",
  "/app/jobs",
  "/app/events",
  "/app/civic",
  "/app/alerts",
  "/app/classifieds",
];

type NavGlyph =
  | "feed"
  | "messages"
  | "circles"
  | "radio"
  | "jobs"
  | "events"
  | "civic"
  | "alerts"
  | "classifieds"
  | "admin"
  | "members"
  | "profile";

type NavTab = {
  href: string;
  key: DictKey;
  shortKey: DictKey;
  glyph: NavGlyph;
};

const discoverTabs: NavTab[] = [
  { href: "/app", key: "feed", shortKey: "navFeed", glyph: "feed" },
  { href: "/app/messages", key: "messages", shortKey: "navChat", glyph: "messages" },
  { href: "/app/circles", key: "circles", shortKey: "navCircles", glyph: "circles" },
  { href: "/app/radio", key: "radio", shortKey: "navRadio", glyph: "radio" },
];

const servicesTab: NavTab = {
  href: "/app/services",
  key: "services",
  shortKey: "navServices",
  glyph: "jobs",
};

const radioTab: NavTab = {
  href: "/app/radio",
  key: "radio",
  shortKey: "navRadio",
  glyph: "radio",
};

const manageTab: NavTab = {
  href: "/app/admin",
  key: "manage",
  shortKey: "navAdmin",
  glyph: "admin",
};

const profileTab: NavTab = {
  href: "/app/profile",
  key: "profile",
  shortKey: "navMe",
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
  // Local services hub covers all service destinations in the side menu.
  if (base === "/app/services") {
    return SERVICE_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  }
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
  pendingHref,
  onNavigate,
  chatUnread = 0,
}: {
  tabs: NavTab[];
  pathname: string;
  hash?: string;
  locale: Locale;
  pendingHref?: string | null;
  onNavigate?: (href: string) => void;
  chatUnread?: number;
  size?: number;
}) {
  return (
    <>
      {tabs.map((tab) => {
        const routeActive = isActivePath(pathname, tab.href, hash);
        const pendingBase = pendingHref ? pathOnly(pendingHref) : "";
        const tabBase = pathOnly(tab.href);
        const pendingActive = Boolean(
          pendingHref &&
            (tabBase === "/app/services"
              ? SERVICE_PATHS.some(
                  (p) => pendingBase === p || pendingBase.startsWith(`${p}/`),
                )
              : pendingBase === tabBase) &&
            (hashOnly(tab.href)
              ? (hashOnly(pendingHref) || "jobs") === hashOnly(tab.href)
              : true),
        );
        const active = pendingActive || (!pendingHref && routeActive);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            prefetch
            className={`nav-link ${active ? "is-active" : ""} ${
              pendingActive && !routeActive ? "is-pending" : ""
            }`}
            onPointerDown={() => onNavigate?.(tab.href)}
            onClick={(e) => {
              const targetHash = hashOnly(tab.href);
              const samePath = pathOnly(tab.href) === pathname;
              // Hash tabs (admin sections) — swap in place, no route skeleton.
              if (samePath && targetHash) {
                e.preventDefault();
                window.history.replaceState(null, "", `${pathname}#${targetHash}`);
                window.dispatchEvent(new HashChangeEvent("hashchange"));
              }
              onNavigate?.(tab.href);
            }}
            aria-label={
              tab.glyph === "messages" && chatUnread > 0
                ? `${t(locale, tab.key)}, ${
                    chatUnread === 1
                      ? t(locale, "unreadMessagesOne")
                      : tf(locale, "unreadMessages", { count: chatUnread })
                  }`
                : undefined
            }
          >
            <span className="nav-icon">
              <BottomNavIcon name={tab.glyph} active={active} />
            </span>
            <span className="nav-link-text">{t(locale, tab.key)}</span>
            {tab.glyph === "messages" && chatUnread > 0 ? (
              <span className="nav-count" aria-hidden>
                {chatUnread > 9 ? "9+" : chatUnread}
              </span>
            ) : null}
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
    const section = ADMIN_TABS.find((tab) => tab.id === (hash || "jobs"));
    return section ? t(locale, section.titleKey) : t(locale, "manage");
  }
  if (pathname.startsWith("/app/messages")) return t(locale, "messages");
  if (pathname.startsWith("/app/circles")) return t(locale, "circles");
  if (pathname.startsWith("/app/services")) return t(locale, "services");
  if (pathname.startsWith("/app/jobs")) return t(locale, "jobs");
  if (pathname.startsWith("/app/events")) return t(locale, "events");
  if (pathname.startsWith("/app/civic")) return t(locale, "civic");
  if (pathname.startsWith("/app/alerts")) return t(locale, "alerts");
  if (pathname.startsWith("/app/classifieds")) return t(locale, "classifieds");
  if (pathname.startsWith("/app/radio")) return t(locale, "radio");
  if (pathname.startsWith("/app/profile")) return t(locale, "profile");
  return t(locale, "feed");
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { locale, user, token, logout } = useAuth();
  const { connected } = useRealtime();
  const chatUnread = useChatUnread(token, user?.id ?? null, connected);
  const [hash, setHash] = useState("");
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [showRouteLoader, setShowRouteLoader] = useState(false);
  const [phoneChrome, setPhoneChrome] = useState(false);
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
  const contextLabel = pageContext(
    pendingHref ? pathOnly(pendingHref) : pathname,
    locale,
    pendingHref ? hashOnly(pendingHref) || hash : hash,
  );
  const userRole = roleLabel(user?.role, locale);

  function markNavigate(href: string) {
    const nextPath = pathOnly(href);
    const nextHash = hashOnly(href);
    // Same route + hash tab (e.g. /app/admin#broadcasts) — keep page mounted.
    if (nextPath === pathname) {
      setPendingHref(null);
      setShowRouteLoader(false);
      if (nextHash) setHash(nextHash);
      return;
    }
    setPendingHref(href);
    startTransition(() => {
      router.prefetch(nextPath);
    });
  }

  function goBack() {
    if (window.history.length > 1) router.back();
    else router.push("/app");
  }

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

  // Phone bottom bar: Services stays reachable for every role (Admin replaces Radio).
  const mobileTabs: NavTab[] = isAdmin
    ? [discoverTabs[0], discoverTabs[1], servicesTab, manageTab, profileTab]
    : [discoverTabs[0], discoverTabs[1], servicesTab, radioTab, profileTab];
  // Tab destinations are top level on phones, so only deeper pages get a back button.
  const onAdmin = pathname === "/app/admin";
  const inAdminSection = onAdmin && Boolean(hash);
  const mobileBack =
    inAdminSection || !mobileTabs.some((tab) => pathOnly(tab.href) === pathname);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    function syncPhone() {
      setPhoneChrome(mq.matches);
    }
    syncPhone();
    mq.addEventListener("change", syncPhone);
    return () => mq.removeEventListener("change", syncPhone);
  }, []);

  useEffect(() => {
    function syncHash() {
      setHash(typeof window !== "undefined" ? window.location.hash.replace(/^#/, "") : "");
    }
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, [pathname]);

  useEffect(() => {
    setPendingHref(null);
    setShowRouteLoader(false);
  }, [pathname, hash]);

  useEffect(() => {
    if (!pendingHref) {
      setShowRouteLoader(false);
      return;
    }
    // Show skeleton almost immediately so navigation feels intentional.
    const showTimer = window.setTimeout(() => setShowRouteLoader(true), 40);
    // Never leave the shell stuck on skeleton if route/hash events are missed.
    const clearTimer = window.setTimeout(() => {
      setPendingHref(null);
      setShowRouteLoader(false);
    }, 2200);
    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(clearTimer);
    };
  }, [pendingHref]);

  useEffect(() => {
    for (const route of PREFETCH_ROUTES) {
      router.prefetch(route);
    }
  }, [router]);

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
          <p className="app-shell-watermark-name">{t(locale, "brand")}</p>
          <p className="app-shell-watermark-tag">{t(locale, "localVoicesAcrossIndia")}</p>
          <p className="app-shell-watermark-credit">
            {t(locale, "developedByCredit")}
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
                aria-label={t(locale, "back")}
                title={t(locale, "back")}
                onClick={goBack}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true" fill="none">
                  <path
                    d="M15 5.5 8.5 12 15 18.5"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            )}
            <div className="app-header-brand-block">
              <Link href="/app" className="app-brand">
                <BrandWordmark locale={locale} />
              </Link>
              <p className="app-header-tagline">{t(locale, "tagline")}</p>
            </div>
            {user && (
              <div className="app-header-context">
                <div className="app-header-meta-page">
                  <span className="app-header-meta-label">{t(locale, "nowViewing")}</span>
                  <strong>{contextLabel}</strong>
                </div>
                <div className="app-header-meta-place" title={placeDetail}>
                  <span className="app-header-meta-label">{t(locale, "yourArea")}</span>
                  <div className="app-header-place-parts">
                    {user.location.village && (
                      <span>
                        <em>{t(locale, "village")}</em> {user.location.village}
                      </span>
                    )}
                    {user.location.mandal && (
                      <span>
                        <em>{t(locale, "mandal")}</em> {user.location.mandal}
                      </span>
                    )}
                    {user.location.district && (
                      <span>
                        <em>{t(locale, "district")}</em> {user.location.district}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="app-header-right">
            {user && !onFeed && (
              <>
                {!phoneChrome ? <NotificationCenter /> : null}
                <div
                  className={`app-header-live ${connected ? "is-live" : "is-offline"}`}
                  title={connected ? t(locale, "realtimeOn") : t(locale, "reconnecting")}
                >
                  <span className="app-header-live-dot" aria-hidden />
                  <span className="app-header-live-label">
                    {connected ? t(locale, "online") : t(locale, "offline")}
                  </span>
                </div>
              </>
            )}
            {user && canPost && (
              <div className="app-header-publish" aria-label={t(locale, "publish")}>
                {showInstantLive && (
                  <button
                    type="button"
                    className="header-publish-btn is-live"
                    onClick={openComposeLive}
                    aria-label={t(locale, "goLive")}
                    title={t(locale, "goLive")}
                  >
                    {t(locale, "goLiveShort")}
                  </button>
                )}
                <button
                  type="button"
                  className="header-publish-btn is-post"
                  onClick={openComposePost}
                  aria-label={t(locale, "composePost")}
                  title={t(locale, "newPost")}
                >
                  {t(locale, "newPost")}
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
                      {(() => {
                        const badge = trustBadgeLabel({
                          verified: user.verified,
                          verifiedLocked: user.verifiedLocked,
                          trustScore: user.trustScore,
                          role: user.role,
                        }, locale);
                        if (badge.kind === "new") return "";
                        const label =
                          badge.kind === "verified"
                            ? t(locale, "verified")
                            : badge.kind === "trusted"
                              ? t(locale, "trusted")
                              : badge.label;
                        return ` · ${label}`;
                      })()}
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

        {user && onFeed && (
          <div className="app-header-meta">
            <div className="feed-toolbar-slot" />

            {!phoneChrome ? <NotificationCenter /> : null}

            <div
              className={`app-header-live ${connected ? "is-live" : "is-offline"}`}
              title={connected ? t(locale, "realtimeOn") : t(locale, "reconnecting")}
            >
              <span className="app-header-live-dot" aria-hidden />
              <span className="app-header-live-label">
                {connected ? t(locale, "online") : t(locale, "offline")}
              </span>
            </div>
          </div>
        )}
      </header>

      {user && (
        <div className={`mobile-topbar ${mobileBack ? "has-back" : ""}`}>
          {mobileBack && (
            <button
              type="button"
              className="nav-back"
              aria-label={t(locale, "back")}
              onClick={inAdminSection ? backToHub : goBack}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" fill="none">
                <path
                  d="M15 5.5 8.5 12 15 18.5"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          )}
          <div className="mobile-topbar-title">
            {onFeed && !pendingHref ? (
              <span className="app-brand">
                <BrandWordmark locale={locale} />
              </span>
            ) : onAdmin && !hash && !pendingHref ? (
              t(locale, "manage")
            ) : (
              contextLabel
            )}
          </div>
          {onFeed ? <div className="feed-toolbar-slot" /> : null}
          {phoneChrome ? <NotificationCenter /> : null}
          {canPost && onFeed && (
            <div className="mobile-publish" aria-label={t(locale, "publish")}>
              {showInstantLive && (
                <button
                  type="button"
                  className="header-publish-btn is-live"
                  onClick={openComposeLive}
                  aria-label={t(locale, "goLive")}
                  title={t(locale, "goLive")}
                >
                  {t(locale, "goLiveShort")}
                </button>
              )}
              <button
                type="button"
                className="header-publish-btn is-post"
                onClick={openComposePost}
                aria-label={t(locale, "composePost")}
                title={t(locale, "newPost")}
              >
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden>
                  <path
                    d="M12 5v14M5 12h14"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </div>
          )}
        </div>
      )}

      <div className="app-layout">
        <aside className="glass side-nav hidden md:flex" aria-label={t(locale, "primaryNav")}>
          <div className="side-nav-head">
            <p className="side-nav-label">{t(locale, "browse")}</p>
          </div>

          <nav className="side-nav-list" aria-label={t(locale, "browse")}>
            <NavItems
              tabs={discoverTabs}
              pathname={pathname}
              locale={locale}
              pendingHref={pendingHref}
              onNavigate={markNavigate}
              chatUnread={chatUnread}
            />
          </nav>

          <SideGroup label={t(locale, "services")}>
            <NavItems
              tabs={[servicesTab]}
              pathname={pathname}
              locale={locale}
              pendingHref={pendingHref}
              onNavigate={markNavigate}
            />
          </SideGroup>

          {isAdmin && (
            <SideGroup label={t(locale, "manage")}>
              <NavItems
                tabs={[manageTab]}
                pathname={pathname}
                locale={locale}
                pendingHref={pendingHref}
                onNavigate={markNavigate}
              />
            </SideGroup>
          )}

          <SideGroup label={t(locale, "account")}>
            <NavItems
              tabs={[profileTab]}
              pathname={pathname}
              locale={locale}
              pendingHref={pendingHref}
              onNavigate={markNavigate}
            />
          </SideGroup>

          <Link
            href="/app/civic"
            className="side-nav-cta"
            prefetch
            onPointerDown={() => markNavigate("/app/civic")}
            onClick={() => markNavigate("/app/civic")}
          >
            {t(locale, "reportIssue")}
          </Link>
        </aside>

        <a className="skip-link" href="#main-content">
          {t(locale, "skipToContent")}
        </a>
        <main id="main-content" className={`app-main ${pendingHref ? "is-navigating" : ""}`} tabIndex={-1}>
          {pendingHref ? (
            <div className="route-loading-bar" aria-hidden />
          ) : null}
          {showRouteLoader && pendingHref ? (
            <RouteLoader title={contextLabel} href={pendingHref} />
          ) : (
            <PageTransition>{children}</PageTransition>
          )}
        </main>
      </div>

      <OnboardingGuide />

      <nav className="bottom-nav" aria-label={t(locale, "primaryNav")}>
        {mobileTabs.map((tab) => {
          const routeActive = isActivePath(pathname, tab.href, hash);
          const pendingActive = Boolean(
            pendingHref && pathOnly(pendingHref) === pathOnly(tab.href),
          );
          const active = pendingActive || (!pendingHref && routeActive);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              prefetch
              className={`${active ? "is-active" : ""} ${
                pendingActive && !routeActive ? "is-pending" : ""
              }`}
              onPointerDown={() => markNavigate(tab.href)}
              onClick={(e) => {
                markNavigate(tab.href);
                if (openHashOnSamePage(tab.href)) e.preventDefault();
              }}
              aria-label={
                tab.glyph === "messages" && chatUnread > 0
                  ? `${t(locale, tab.key)}, ${
                      chatUnread === 1
                        ? t(locale, "unreadMessagesOne")
                        : tf(locale, "unreadMessages", { count: chatUnread })
                    }`
                  : undefined
              }
            >
              <span className="bottom-nav-icon">
                <BottomNavIcon name={tab.glyph} active={active} />
                {tab.glyph === "messages" && chatUnread > 0 ? (
                  <span className="nav-count" aria-hidden>
                    {chatUnread > 9 ? "9+" : chatUnread}
                  </span>
                ) : null}
              </span>
              <span className="nav-full truncate px-0.5">{t(locale, tab.key)}</span>
              <span className="nav-short truncate px-0.5">{t(locale, tab.shortKey)}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
