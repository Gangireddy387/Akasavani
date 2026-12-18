/** Build a WhatsApp share URL (works on mobile + desktop wa.me). */
export function whatsappShareUrl(text: string) {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function buildListingShareText(opts: {
  title: string;
  detail: string;
  place?: string;
  url?: string;
  label?: string;
}) {
  const parts = [
    opts.title,
    "",
    opts.detail,
    opts.place ? `\n📍 ${opts.place}` : "",
    "",
    `— ${opts.label || "Akasavani"}`,
    opts.url || "",
  ].filter((p) => p !== undefined);
  return parts.join("\n").trim();
}

/** Prefer Web Share, then WhatsApp, then clipboard. */
export async function shareWithWhatsApp(opts: {
  title: string;
  text: string;
  url?: string;
}): Promise<"shared" | "whatsapp" | "copied" | "cancelled" | "unavailable"> {
  const full = opts.url ? `${opts.text}\n${opts.url}` : opts.text;
  try {
    if (typeof navigator !== "undefined" && navigator.share) {
      await navigator.share({ title: opts.title, text: opts.text, url: opts.url });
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
