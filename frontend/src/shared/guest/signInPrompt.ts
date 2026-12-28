import { track } from "@/shared/analytics/analytics";

export const SIGN_IN_PROMPT_EVENT = "akasavani-signin-prompt";

export type SignInReason =
  | "like"
  | "comment"
  | "report"
  | "follow"
  | "join_live"
  | "tip"
  | "post"
  | "apply"
  | "rsvp"
  | "contact"
  | "general";

/** Ask a visitor to sign in or join; the guest shell shows the sheet. */
export function promptSignIn(reason: SignInReason = "general") {
  if (typeof window === "undefined") return;
  track("signin_prompt", { reason });
  window.dispatchEvent(new CustomEvent(SIGN_IN_PROMPT_EVENT, { detail: { reason } }));
}
