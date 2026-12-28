"use client";

import dynamic from "next/dynamic";
import { RouteLoader } from "@/shared/components/RouteLoader";

const AdsPage = dynamic(() => import("@/modules/ads/pages/AdsPage"), {
  ssr: false,
  loading: () => <RouteLoader title="Advertise" href="/app/ads" />,
});

export default AdsPage;
