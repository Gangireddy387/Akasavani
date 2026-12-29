import { isLocale } from "@/shared/i18n/locales";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { track } from "@/shared/analytics/analytics";

export type ShareModule =
  | "post"
  | "job"
  | "event"
  | "alert"
  | "classified"
  | "civic";

export type ShareLinkDetail = {
  title: string;
  text: string;
  url: string;
  module: ShareModule;
};

export const SHARE_LINK_EVENT = "akasavani-share-link";

const MODULE_PATH: Record<ShareModule, string> = {
  post: "/app",
  job: "/app/jobs",
  event: "/app/events",
  alert: "/app/alerts",
  classified: "/app/classifieds",
  civic: "/app/civic",
};

const MODULE_LABEL_KEY: Record<ShareModule, "shareLocalNews" | "shareJobs" | "shareEvents" | "shareAlerts" | "shareClassifieds" | "shareCivic"> = {
  post: "shareLocalNews",
  job: "shareJobs",
  event: "shareEvents",
  alert: "shareAlerts",
  classified: "shareClassifieds",
  civic: "shareCivic",
};

function shareLocale(): Locale {
  if (typeof window === "undefined") return "en";
  const stored = localStorage.getItem("akasavani_locale");
  return isLocale(stored) ? stored : "en";
}

/** Build a WhatsApp share URL (works on mobile + desktop wa.me). */
export function whatsappShareUrl(text: string) {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

function getAppOrigin() {
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin;
  }
  return (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    "https://akasavani.app"
  ).replace(/\/$/, "");
}

/** District-branded line used in WhatsApp footers. */
export function districtBrandLine(
  district?: string | null,
  module?: ShareModule,
  locale: Locale = shareLocale(),
) {
  const place = String(district || "").trim();
  const channel = module ? t(locale, MODULE_LABEL_KEY[module]) : null;
  if (place && channel) return `Akasavani · ${place} · ${channel}`;
  if (place) return `Akasavani · ${place}`;
  if (channel) return `Akasavani · ${channel}`;
  return "Akasavani";
}

/**
 * Public share landing URL (WhatsApp-friendly) with district branding params.
 * Opens `/share` which deep-links into the app module.
 */
export function buildDistrictDeepLink(opts: {
  module: ShareModule;
  id: string;
  district?: string | null;
  mandal?: string | null;
  title?: string | null;
}) {
  const origin = getAppOrigin();
  const params = new URLSearchParams();
  params.set("m", opts.module);
  params.set("id", String(opts.id));
  if (opts.district?.trim()) params.set("d", opts.district.trim());
  if (opts.mandal?.trim()) params.set("md", opts.mandal.trim());
  if (opts.title?.trim()) params.set("t", opts.title.trim().slice(0, 90));
  return `${origin}/share?${params.toString()}`;
}

/** In-app path for a shared item (after /share handoff). */
export function buildAppDeepPath(opts: {
  module: ShareModule;
  id: string;
  district?: string | null;
}) {
  const base = MODULE_PATH[opts.module];
  const params = new URLSearchParams();
  if (opts.module === "post") params.set("post", opts.id);
  else params.set("id", opts.id);
  if (opts.district?.trim()) params.set("d", opts.district.trim());
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

function buildListingShareText(opts: {
  title: string;
  detail: string;
  place?: string;
  url?: string;
  label?: string;
  /** Preferred: district name for branding */
  district?: string | null;
  module?: ShareModule;
}) {
  const brand = opts.district
    ? districtBrandLine(opts.district, opts.module)
    : opts.label || districtBrandLine(opts.place, opts.module);
  const placeBits = [opts.place, opts.district].filter(
    (v, i, arr) => Boolean(v) && arr.indexOf(v) === i,
  );
  const placeLine = placeBits.length ? `📍 ${placeBits.join(" · ")}` : "";
  const detail = String(opts.detail || "").trim().slice(0, 280);
  const lines = [`🗞 ${opts.title}`, ""];
  if (detail) {
    lines.push(detail, "");
  }
  if (placeLine) {
    lines.push(placeLine, "");
  }
  lines.push(`— ${brand}`);
  if (opts.url) lines.push(opts.url);
  return lines.join("\n").trim();
}

/** One-shot: build branded text + visit link, then open the copy/open sheet. */
export async function shareAkasavaniItem(opts: {
  module: ShareModule;
  id: string;
  title: string;
  detail: string;
  district?: string | null;
  mandal?: string | null;
  place?: string | null;
}): Promise<"shared" | "whatsapp" | "copied" | "cancelled" | "unavailable" | "sheet"> {
  const url = buildDistrictDeepLink({
    module: opts.module,
    id: opts.id,
    district: opts.district,
    mandal: opts.mandal,
    title: opts.title,
  });
  const text = buildListingShareText({
    title: opts.title,
    detail: opts.detail,
    place: opts.place || undefined,
    district: opts.district,
    module: opts.module,
    url,
  });
  track("share_click", { module: opts.module, district: opts.district || null });
  const detail: ShareLinkDetail = { title: opts.title, text, url, module: opts.module };
  if (typeof window !== "undefined") {
    const event = new CustomEvent<ShareLinkDetail>(SHARE_LINK_EVENT, {
      detail,
      cancelable: true,
    });
    window.dispatchEvent(event);
    if (event.defaultPrevented) return "sheet";
  }
  return shareOnWhatsApp(detail);
}

/** Send the prepared share text through the system sheet or WhatsApp. */
export async function shareOnWhatsApp(opts: {
  title: string;
  text: string;
  url?: string;
}): Promise<"shared" | "whatsapp" | "copied" | "cancelled" | "unavailable"> {
  const full = opts.url && !opts.text.includes(opts.url)
    ? `${opts.text}\n${opts.url}`
    : opts.text;
  try {
    if (typeof navigator !== "undefined" && navigator.share) {
      await navigator.share({
        title: opts.title,
        text: opts.text,
        url: opts.url,
      });
      return "shared";
    }
  } catch {
    return "cancelled";
  }

  if (typeof window !== "undefined") {
    window.open(whatsappShareUrl(full), "_blank", "noopener,noreferrer");
    return "whatsapp";
  }

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(full);
      return "copied";
    }
  } catch {
    /* ignore */
  }
  return "unavailable";
}
