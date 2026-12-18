"use client";

import dynamic from "next/dynamic";
import { RouteLoader } from "@/shared/components/RouteLoader";

const MessagesPage = dynamic(() => import("@/modules/chat/pages/MessagesPage"), {
  ssr: false,
  loading: () => <RouteLoader title="Messages" href="/app/messages" />,
});

export default MessagesPage;