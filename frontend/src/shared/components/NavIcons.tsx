import {
  ChevronLeft,
  EllipsisVertical,
  Flag,
  Forward,
  LogOut,
  MessageCircle,
  Paperclip,
  Phone,
  PhoneOff,
  Radio,
  SendHorizontal,
  Smile,
  ThumbsDown,
  ThumbsUp,
  Video,
  type LucideIcon,
  type LucideProps,
} from "lucide-react";

type IconProps = {
  size?: number;
  className?: string;
};

function make(Icon: LucideIcon, extra?: LucideProps) {
  function NavIcon({ size = 18, className }: IconProps) {
    const px = `${size}px`;
    return (
      <Icon
        size={size}
        strokeWidth={1.9}
        className={`nav-svg-icon ${className || ""}`.trim()}
        style={{ width: px, height: px, minWidth: px, minHeight: px, maxWidth: "none" }}
        aria-hidden
        {...extra}
      />
    );
  }
  return NavIcon;
}

export const IconVideoCall = make(Video);
export const IconCallAccept = make(Phone);
export const IconCallEnd = make(PhoneOff);
export const IconEmoji = make(Smile);
export const IconAttach = make(Paperclip);
export const IconSend = make(SendHorizontal);
export const IconChevronLeft = make(ChevronLeft);
export const IconMoreVert = make(EllipsisVertical);
export const IconRadio = make(Radio);
export const IconLike = make(ThumbsUp);
export const IconUnlike = make(ThumbsDown);
export const IconComment = make(MessageCircle);
export const IconShare = make(Forward);
export const IconReport = make(Flag);
export const IconLogout = make(LogOut);
