export type LinkedPart =
  | { type: "text"; value: string }
  | { type: "link"; value: string; href: string };

const URL_RE =
  /(?:https?:\/\/|www\.|wa\.me\/|(?:api\.)?whatsapp\.com\/)[^\s<>"']+/gi;

function trimUrl(raw: string) {
  return raw.replace(/[),.;!?]+$/g, "");
}

export function hrefForDetected(raw: string) {
  const value = trimUrl(String(raw || "").trim());
  if (/^https?:\/\//i.test(value)) return value;
  if (/^www\./i.test(value)) return `https://${value}`;
  return `https://${value}`;
}

/** Split plain text into copy and tappable link parts. */
export function splitLinkedText(text: string): LinkedPart[] {
  const source = String(text || "");
  if (!source) return [];
  const parts: LinkedPart[] = [];
  let last = 0;
  for (const match of source.matchAll(URL_RE)) {
    const raw = match[0];
    const index = match.index ?? 0;
    if (index > last) parts.push({ type: "text", value: source.slice(last, index) });
    const value = trimUrl(raw);
    parts.push({ type: "link", value, href: hrefForDetected(value) });
    last = index + value.length;
  }
  if (last < source.length) parts.push({ type: "text", value: source.slice(last) });
  return parts.length ? parts : [{ type: "text", value: source }];
}

export function digitsOnly(value: string) {
  return String(value || "").replace(/\D/g, "");
}

export function whatsappHref(phone: string) {
  const digits = digitsOnly(phone);
  if (!digits) return "";
  const withCountry = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${withCountry}`;
}

export function telHref(phone: string) {
  const trimmed = String(phone || "").trim();
  if (!trimmed) return "";
  return trimmed.startsWith("+") ? `tel:${trimmed.replace(/[^\d+]/g, "")}` : `tel:${digitsOnly(trimmed)}`;
}

export async function copyText(value: string) {
  if (!value) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    /* fall through */
  }
  try {
    const field = document.createElement("textarea");
    field.value = value;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.left = "-9999px";
    document.body.appendChild(field);
    field.select();
    const ok = document.execCommand("copy");
    field.remove();
    return ok;
  } catch {
    return false;
  }
}

/** Open a visit, WhatsApp, call, or mail link from web and the Android shell. */
export function openHref(href: string) {
  if (!href || typeof window === "undefined") return;
  const appLink = /^(tel:|mailto:)/i.test(href) || /wa\.me|whatsapp\.com/i.test(href);
  if (appLink) {
    window.location.href = href;
    return;
  }
  const opened = window.open(href, "_blank", "noopener,noreferrer");
  if (!opened) window.location.href = href;
}
