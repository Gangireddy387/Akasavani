import type { ReactNode } from "react";

type IconProps = {
  size?: number;
  className?: string;
};

function Svg({
  size = 18,
  className,
  children,
}: IconProps & { children: ReactNode }) {
  const px = `${size}px`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`nav-svg-icon ${className || ""}`.trim()}
      style={{ width: px, height: px, minWidth: px, minHeight: px, maxWidth: "none" }}
      aria-hidden
    >
      {children}
    </svg>
  );
}

export function IconFeed(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 6h16M4 12h16M4 18h10" />
    </Svg>
  );
}

export function IconCircles(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="9" cy="10" r="3.2" />
      <circle cx="16" cy="10" r="3.2" />
      <path d="M3.5 19c.8-2.4 2.8-3.6 5.5-3.6s4.7 1.2 5.5 3.6" />
      <path d="M12.2 19c.5-1.6 1.7-2.5 3.8-2.5 2.2 0 3.6 1 4.3 2.5" />
    </Svg>
  );
}

/** Messages / chat */
export function IconMessages(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4.5 6.5h15v9.5H9.2L4.5 20V6.5Z" />
      <path d="M8 10.2h8M8 13.2h5.5" />
    </Svg>
  );
}

/** 1:1 video call */
export function IconVideoCall(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="2.5" y="6.5" width="12.5" height="11" rx="2.2" />
      <path d="M15 10.2l6-3.2v10l-6-3.2" />
    </Svg>
  );
}

/** Green accept / phone pick-up */
export function IconCallAccept(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M7.2 3.8c.6-.6 1.6-.5 2.1.2l1.3 1.8c.4.6.3 1.4-.2 1.9l-.9.9c.7 1.4 1.8 2.5 3.2 3.2l.9-.9c.5-.5 1.3-.6 1.9-.2l1.8 1.3c.7.5.8 1.5.2 2.1l-1.1 1.1c-.6.6-1.5.9-2.3.7-2.7-.6-5.2-2.2-7.1-4.1S3.9 8.1 3.3 5.4c-.2-.8.1-1.7.7-2.3L7.2 3.8Z" />
    </Svg>
  );
}

/** Red decline / hang up */
export function IconCallEnd(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4.2 14.8c2.4-1.5 5-2.3 7.8-2.3s5.4.8 7.8 2.3c.7.4.8 1.4.3 2l-.8 1c-.4.5-1.1.6-1.7.3-1.7-.9-3.6-1.4-5.6-1.4s-3.9.5-5.6 1.4c-.6.3-1.3.2-1.7-.3l-.8-1c-.5-.6-.4-1.6.3-2Z" />
    </Svg>
  );
}

export function IconEmoji(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.5 10.2h.01M15.5 10.2h.01" />
      <path d="M8.8 14.2c1.1 1.2 2.5 1.8 3.2 1.8s2.1-.6 3.2-1.8" />
    </Svg>
  );
}

export function IconAttach(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M16.2 11.2l-5.6 5.6a3.2 3.2 0 0 1-4.5-4.5l7-7a2.2 2.2 0 0 1 3.1 3.1l-7 7a1.1 1.1 0 0 1-1.6-1.6l5.7-5.7" />
    </Svg>
  );
}

export function IconSend(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4.2 11.8L19.5 4.5 12.2 19.8l-1.4-6.4L4.2 11.8Z" />
      <path d="M10.8 13.4L19.5 4.5" />
    </Svg>
  );
}

export function IconGroupAdd(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="9" cy="9.5" r="2.8" />
      <path d="M3.8 18c.7-2.2 2.5-3.3 5.2-3.3s4.5 1.1 5.2 3.3" />
      <path d="M17 8v5M14.5 10.5H19.5" />
    </Svg>
  );
}

export function IconChevronLeft(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M15 5.5L8.5 12 15 18.5" />
    </Svg>
  );
}

export function IconMoreVert(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="5.5" r="1.35" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.35" fill="currentColor" stroke="none" />
      <circle cx="12" cy="18.5" r="1.35" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function IconStudio(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="4" y="5" width="16" height="14" rx="2.5" />
      <circle cx="9.5" cy="11" r="2.2" />
      <path d="M4 16.5l4.2-3.2 3.1 2.4 3.4-4.2L20 15.2" />
    </Svg>
  );
}

export function IconJobs(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="3.5" y="8" width="17" height="11.5" rx="2.2" />
      <path d="M9 8V6.8A1.8 1.8 0 0 1 10.8 5h2.4A1.8 1.8 0 0 1 15 6.8V8" />
      <path d="M3.5 13h17" />
    </Svg>
  );
}

/** Live radio / Radio Garden */
export function IconRadio(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="13.5" r="2.2" />
      <path d="M5.8 13.5a6.2 6.2 0 0 1 12.4 0" />
      <path d="M3.2 13.5a8.8 8.8 0 0 1 17.6 0" />
      <path d="M12 5.2v3.2" />
      <circle cx="12" cy="4.4" r="1" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function IconEvents(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="4" y="5.5" width="16" height="14" rx="2.2" />
      <path d="M8 3.8v3.2M16 3.8v3.2M4 10.5h16" />
      <path d="M9 14.5h2M13 14.5h2M9 17.2h6" />
    </Svg>
  );
}

export function IconCivic(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 19.5h16" />
      <path d="M6.5 19.5V10l5.5-4.5L17.5 10v9.5" />
      <path d="M10 19.5v-4h4v4" />
      <path d="M10.5 12h3" />
    </Svg>
  );
}

export function IconProfile(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="9" r="3.4" />
      <path d="M5 19.2c1.2-3 3.5-4.5 7-4.5s5.8 1.5 7 4.5" />
    </Svg>
  );
}

/** Shield / admin */
export function IconAdmin(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 3.5 19 6.2v5.3c0 4.4-2.9 7.4-7 8.8-4.1-1.4-7-4.4-7-8.8V6.2L12 3.5z" />
      <path d="M9.2 12.1 11 13.9l3.8-3.8" />
    </Svg>
  );
}

/** Thumbs-up like */
export function IconLike(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M7.5 11v8.5H5.2A1.2 1.2 0 0 1 4 18.3v-5.9c0-.7.5-1.2 1.2-1.2H7.5z" />
      <path d="M7.5 11l2.2-5.1c.3-.7 1.1-1.1 1.9-.9.6.1 1 .7 1 1.3v2.7h4.2c1.2 0 2.1 1.1 1.9 2.3l-1 5.5c-.2 1-.9 1.7-1.9 1.7H7.5" />
    </Svg>
  );
}

/** Thumbs-down / unlike */
export function IconUnlike(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M16.5 13V4.5h2.3c.7 0 1.2.5 1.2 1.2v5.9c0 .7-.5 1.2-1.2 1.2H16.5z" />
      <path d="M16.5 13l-2.2 5.1c-.3.7-1.1 1.1-1.9.9-.6-.1-1-.7-1-1.3v-2.7H7.2c-1.2 0-2.1-1.1-1.9-2.3l1-5.5c.2-1 .9-1.7 1.9-1.7H16.5" />
    </Svg>
  );
}

/** Message / comment bubble */
export function IconComment(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4.5 6.2c0-1 .8-1.8 1.8-1.8h11.4c1 0 1.8.8 1.8 1.8v7.4c0 1-.8 1.8-1.8 1.8H10l-3.8 3.2v-3.2H6.3c-1 0-1.8-.8-1.8-1.8V6.2z" />
      <path d="M8 9.2h8M8 12h5.5" />
    </Svg>
  );
}

/** Share / send */
export function IconShare(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M14.2 5.5 20 12l-5.8 6.5" />
      <path d="M20 12H9.2c-2.6 0-4.7 2-4.7 4.5V19" />
    </Svg>
  );
}

/** Report / flag */
export function IconReport(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M5 21V4" />
      <path d="M5 4.2h12l-2.6 3.8L17 11.8H5Z" fill="currentColor" stroke="none" />
    </Svg>
  );
}

/** Log out / door with arrow */
export function IconLogout(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M10 4.5H7.2A2.2 2.2 0 0 0 5 6.7v10.6A2.2 2.2 0 0 0 7.2 19.5H10" />
      <path d="M14.5 12H8.2" />
      <path d="M14.5 12 11.8 9.3M14.5 12l-2.7 2.7" />
      <path d="M14.5 4.5h2.3A2.2 2.2 0 0 1 19 6.7v10.6a2.2 2.2 0 0 1-2.2 2.2h-2.3" />
    </Svg>
  );
}
