"use client";

export function Skeleton({
  className = "",
  lines = 1,
}: {
  className?: string;
  lines?: number;
}) {
  if (lines <= 1) {
    return <span className={`ui-skeleton ${className}`} aria-hidden />;
  }
  return (
    <div className={`flex flex-col gap-2 ${className}`} aria-hidden>
      {Array.from({ length: lines }).map((_, i) => (
        <span
          key={i}
          className="ui-skeleton"
          style={{ width: i === lines - 1 ? "68%" : "100%" }}
        />
      ))}
    </div>
  );
}
