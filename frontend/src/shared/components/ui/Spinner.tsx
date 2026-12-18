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
  const dim = size === "sm" ? 18 : size === "lg" ? 42 : 26;
  const gradId = `ui-spinner-grad-${size}`;
  return (
    <span
      className={`ui-spinner ${className}`}
      style={{ width: dim, height: dim }}
      role="status"
      aria-label={label}
    >
      <svg
        className="ui-spinner-svg"
        viewBox="0 0 40 40"
        width={dim}
        height={dim}
        aria-hidden
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--sky)" stopOpacity="0.15" />
            <stop offset="45%" stopColor="var(--primary)" stopOpacity="0.85" />
            <stop offset="100%" stopColor="var(--primary)" />
          </linearGradient>
        </defs>
        <circle className="ui-spinner-track" cx="20" cy="20" r="15.5" />
        <circle
          className="ui-spinner-arc"
          cx="20"
          cy="20"
          r="15.5"
          style={{ stroke: `url(#${gradId})` }}
        />
      </svg>
    </span>
  );
}
