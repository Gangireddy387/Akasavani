"use client";

export function Spinner({
  size = "md",
  label = "Loading",
  className = "",
}: {
  size?: "sm" | "md" | "lg";
  label?: string;
  className?: string;
}) {
  const dim = size === "sm" ? "1rem" : size === "lg" ? "2rem" : "1.35rem";
  return (
    <span
      className={`ui-spinner ${className}`}
      style={{ width: dim, height: dim }}
      role="status"
      aria-label={label}
    />
  );
}
