"use client";

import { X } from "lucide-react";
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Button, TextField } from "@/shared/components/ui";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";

const PRESETS = [10, 20, 50, 100];

export function buildUpiPayUrl(opts: {
  vpa: string;
  payee: string;
  amount: number;
  note: string;
}) {
  const params = new URLSearchParams({
    pa: opts.vpa,
    pn: opts.payee,
    am: opts.amount.toFixed(2),
    tn: opts.note,
    cu: "INR",
  });
  return `upi://pay?${params.toString()}`;
}

export function TipAuthorSheet({
  locale,
  vpa,
  payee,
  authorName,
  onClose,
  onStatus,
}: {
  locale: Locale;
  vpa: string;
  payee: string;
  authorName: string;
  onClose: () => void;
  onStatus: (message: string) => void;
}) {
  const [amount, setAmount] = useState(20);
  const [custom, setCustom] = useState("");
  const note = useMemo(
    () => `Support ${authorName || "local voice"} on Akasavani`,
    [authorName],
  );
  const resolvedAmount = custom.trim() ? Number(custom) : amount;
  const validAmount = Number.isFinite(resolvedAmount) && resolvedAmount >= 1;

  async function copyText(value: string, okMessage: string) {
    try {
      await navigator.clipboard.writeText(value);
      onStatus(okMessage);
    } catch {
      onStatus(t(locale, "copyFailed"));
    }
  }

  function openUpi() {
    if (!validAmount) return;
    const url = buildUpiPayUrl({
      vpa,
      payee,
      amount: resolvedAmount,
      note,
    });
    window.location.href = url;
    onStatus(t(locale, "openingUpi"));
  }

  if (typeof document === "undefined") return null;
  // Portaled so contained feed slides (content-visibility) can't trap the fixed sheet
  const host = document.querySelector<HTMLElement>(".app-shell") ?? document.body;
  return createPortal(
    <div className="compose-sheet" role="dialog" aria-modal="true" aria-labelledby="tip-sheet-title">
      <button type="button" className="compose-backdrop" aria-label={t(locale, "close")} onClick={onClose} />
      <div className="compose-panel glass tip-sheet">
        <div className="panel-head">
          <h2 id="tip-sheet-title" className="section-label">
            {t(locale, "tipViaUpi")}
          </h2>
          <button type="button" className="nav-back" aria-label={t(locale, "close")} onClick={onClose}>
            <X size={20} strokeWidth={2} aria-hidden />
          </button>
        </div>
        <p className="meta !mt-0">{t(locale, "tipHint")}</p>
        <p className="meta">
          {payee} · {vpa}
        </p>
        <div className="tip-amount-row">
          {PRESETS.map((preset) => (
            <Button
              key={preset}
              type="button"
              size="sm"
              variant={!custom && amount === preset ? "primary" : "ghost"}
              onClick={() => {
                setAmount(preset);
                setCustom("");
              }}
            >
              ₹{preset}
            </Button>
          ))}
        </div>
        <TextField
          size="sm"
          label={t(locale, "customAmount")}
          value={custom}
          onChange={(e) => setCustom(e.target.value.replace(/[^\d.]/g, ""))}
          inputMode="decimal"
          placeholder="₹"
        />
        <div className="compose-actions">
          <Button type="button" size="sm" variant="ghost" onClick={() => void copyText(vpa, t(locale, "upiCopied"))}>
            {t(locale, "copyUpiId")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="tonal"
            disabled={!validAmount}
            onClick={() =>
              void copyText(
                buildUpiPayUrl({ vpa, payee, amount: resolvedAmount, note }),
                t(locale, "upiLinkCopied"),
              )
            }
          >
            {t(locale, "copyUpiLink")}
          </Button>
          <Button type="button" size="sm" disabled={!validAmount} onClick={openUpi}>
            {t(locale, "payWithUpi")}
          </Button>
        </div>
      </div>
    </div>,
    host,
  );
}
