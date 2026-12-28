"use client";

import {
  BriefcaseBusiness,
  CalendarDays,
  ChartNoAxesColumn,
  CircleUserRound,
  CloudSun,
  Flag,
  House,
  IndianRupee,
  Landmark,
  LayoutGrid,
  Megaphone,
  MessageCircle,
  Radio,
  ScrollText,
  ShieldCheck,
  ShoppingBag,
  TriangleAlert,
  UserPlus,
  UsersRound,
  Wheat,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  feed: House,
  messages: MessageCircle,
  circles: UsersRound,
  radio: Radio,
  jobs: BriefcaseBusiness,
  services: LayoutGrid,
  events: CalendarDays,
  civic: Landmark,
  alerts: TriangleAlert,
  classifieds: ShoppingBag,
  admin: ShieldCheck,
  flag: Flag,
  members: UserPlus,
  profile: CircleUserRound,
  audit: ScrollText,
  insights: ChartNoAxesColumn,
  payouts: IndianRupee,
  ads: Megaphone,
  weather: CloudSun,
  mandi: Wheat,
};

/** Nav and tile icons; stroke follows currentColor so every appearance and dark mode stay visible. */
export function BottomNavIcon({
  name,
  active = false,
}: {
  name: string;
  active?: boolean;
}) {
  const Icon = ICONS[name] ?? LayoutGrid;
  return (
    <span className={`bn-char ${active ? "is-active" : ""}`} aria-hidden>
      <Icon
        strokeWidth={active ? 2.3 : 1.9}
        fill={active ? "currentColor" : "none"}
        fillOpacity={active ? 0.16 : 0}
        absoluteStrokeWidth={false}
      />
    </span>
  );
}
