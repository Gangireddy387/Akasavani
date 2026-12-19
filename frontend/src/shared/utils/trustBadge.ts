import { t, tf } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";

/** Client helper mirroring backend trust badge tiers. */
export function trustBadgeLabel(
  input: {
    verified?: boolean;
    verifiedLocked?: boolean;
    trustScore?: number | null;
    role?: string | null;
  },
  locale: Locale = "en",
): { kind: "verified" | "trusted" | "rising" | "new"; label: string; title: string } {
  const score = Number(input.trustScore ?? 0);
  const officialRole = input.role === "admin" || input.role === "super_admin";
  if ((input.verified && input.verifiedLocked) || officialRole) {
    return {
      kind: "verified",
      label: t(locale, "verified"),
      title: t(locale, "verifiedTitle"),
    };
  }
  if (input.verified || score >= 70) {
    return {
      kind: "trusted",
      label: t(locale, "trusted"),
      title: tf(locale, "trustedTitle", { score }),
    };
  }
  if (score >= 40) {
    return {
      kind: "rising",
      label: t(locale, "rising"),
      title: tf(locale, "risingTitle", { score }),
    };
  }
  return {
    kind: "new",
    label: t(locale, "newVoice"),
    title: tf(locale, "newVoiceTitle", { score }),
  };
}

/** Post chip: admin-verified authors vs high-trust local posts. */
export function localVoiceChip(input: {
  verifiedLocal?: boolean;
  verified?: boolean;
  verifiedLocked?: boolean;
}): "verified" | "localVoice" | null {
  if (input.verified && input.verifiedLocked) return "verified";
  if (input.verifiedLocal) return "localVoice";
  return null;
}
