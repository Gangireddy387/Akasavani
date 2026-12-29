"use client";

import { useState } from "react";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { copyText, openHref, telHref, whatsappHref } from "@/shared/utils/linkify";

type Kind = "url" | "whatsapp" | "phone" | "email";

export function LinkActions({
  locale,
  value,
  href,
  kind = "url",
  label,
}: {
  locale: Locale;
  value: string;
  href?: string;
  kind?: Kind;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);
  const shown = String(value || "").trim();
  if (!shown) return null;

  const openTarget =
    href ||
    (kind === "phone"
      ? telHref(shown)
      : kind === "whatsapp"
        ? whatsappHref(shown) || shown
        : kind === "email"
          ? `mailto:${shown}`
          : shown);
  const copyValue = kind === "url" || kind === "whatsapp" ? href || shown : shown;

  return (
    <div className="link-actions">
      <a
        className="link-actions-value"
        href={openTarget}
        target={kind === "url" || kind === "whatsapp" ? "_blank" : undefined}
        rel={kind === "url" || kind === "whatsapp" ? "noopener noreferrer" : undefined}
        onClick={(event) => {
          if (kind === "phone" || kind === "email") return;
          event.preventDefault();
          openHref(openTarget);
        }}
      >
        {label || shown}
      </a>
      <div className="link-actions-btns">
        <button
          type="button"
          className="link-actions-btn"
          onClick={() => {
            void copyText(copyValue).then((ok) => {
              if (!ok) return;
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          {t(locale, copied ? "linkCopied" : "linkCopy")}
        </button>
        <button type="button" className="link-actions-btn is-open" onClick={() => openHref(openTarget)}>
          {t(locale, kind === "whatsapp" ? "linkOpenWhatsApp" : kind === "phone" ? "linkCall" : "linkOpen")}
        </button>
        {kind === "phone" && whatsappHref(shown) ? (
          <button type="button" className="link-actions-btn is-open" onClick={() => openHref(whatsappHref(shown))}>
            {t(locale, "linkOpenWhatsApp")}
          </button>
        ) : null}
      </div>
    </div>
  );
}
