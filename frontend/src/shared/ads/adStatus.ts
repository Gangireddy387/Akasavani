import type { DictKey } from "@/shared/i18n/translations";
import type { OwnAd } from "@/shared/services/api-client";

export type AdDisplayStatus = OwnAd["status"] | "ended";

export const AD_STATUS: Record<
  AdDisplayStatus,
  { key: DictKey; tone: "primary" | "success" | "tertiary" | "neutral" | "error" }
> = {
  awaiting_payment: { key: "adStatusAwaiting", tone: "tertiary" },
  pending_review: { key: "adStatusReview", tone: "primary" },
  active: { key: "adStatusLive", tone: "success" },
  ended: { key: "adStatusEnded", tone: "neutral" },
  rejected: { key: "adStatusRejected", tone: "error" },
  cancelled: { key: "adStatusCancelled", tone: "neutral" },
};

export function adDisplayStatus(ad: OwnAd): AdDisplayStatus {
  return ad.status === "active" && !ad.running ? "ended" : ad.status;
}

export function adDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
