/** Akasavani mark — sky arc + broadcast waves (voice carried by the sky). */

export function BrandLogo({
  className = "",
  title = "Akasavani",
  size,
}: {
  className?: string;
  title?: string;
  /** Pixel size; omit to size via CSS */
  size?: number;
}) {
  const style = size ? { width: size, height: size } : undefined;

  return (
    <svg
      className={`brand-logo ${className}`}
      style={style}
      viewBox="0 0 40 40"
      width={size || 40}
      height={size || 40}
      role={title ? "img" : "presentation"}
      aria-hidden={title ? undefined : true}
      aria-label={title || undefined}
      xmlns="http://www.w3.org/2000/svg"
    >
      {title ? <title>{title}</title> : null}
      <defs>
        <linearGradient id="akSky" x1="8" y1="4" x2="32" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#1a7a8c" />
          <stop offset="0.55" stopColor="#0a4a5c" />
          <stop offset="1" stopColor="#083848" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill="url(#akSky)" />
      {/* Soft sky glow */}
      <circle cx="20" cy="15" r="9" fill="#7ec8d4" opacity="0.22" />
      {/* Horizon sun / voice source */}
      <circle cx="20" cy="16" r="3.2" fill="#f0f7f8" />
      {/* Broadcast waves */}
      <path
        d="M12.5 18.5c2.2 2.4 5.1 3.7 7.5 3.7s5.3-1.3 7.5-3.7"
        fill="none"
        stroke="#e8f4f6"
        strokeWidth="1.7"
        strokeLinecap="round"
        opacity="0.95"
      />
      <path
        d="M9.5 22.2c3.2 3.4 6.9 5.1 10.5 5.1s7.3-1.7 10.5-5.1"
        fill="none"
        stroke="#c5e4ea"
        strokeWidth="1.55"
        strokeLinecap="round"
        opacity="0.85"
      />
      <path
        d="M7 26.2c4 4.1 8.2 6 13 6s9-1.9 13-6"
        fill="none"
        stroke="#9ecfd9"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.7"
      />
    </svg>
  );
}
