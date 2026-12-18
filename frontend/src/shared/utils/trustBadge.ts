/** Client helper mirroring backend trust badge tiers. */
export function trustBadgeLabel(input: {
  verified?: boolean;
  trustScore?: number | null;
}): { kind: "verified" | "rising" | "new"; label: string; title: string } {
  const score = Number(input.trustScore ?? 0);
  if (input.verified || score >= 70) {
    return {
      kind: "verified",
      label: "Verified",
      title: `Verified local voice · trust ${score}`,
    };
  }
  if (score >= 40) {
    return {
      kind: "rising",
      label: "Rising",
      title: `Rising reporter · trust ${score}/100 (verified at 70)`,
    };
  }
  return {
    kind: "new",
    label: "New",
    title: `New voice · trust ${score}/100`,
  };
}
