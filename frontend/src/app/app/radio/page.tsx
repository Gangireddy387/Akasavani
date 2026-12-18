"use client";

import dynamic from "next/dynamic";
import { RouteLoader } from "@/shared/components/RouteLoader";

const RadioPage = dynamic(() => import("@/modules/radio/pages/RadioPage"), {
  ssr: false,
  loading: () => <RouteLoader title="Radio" href="/app/radio" />,
});

export default RadioPage;