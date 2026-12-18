"use client";

import dynamic from "next/dynamic";
import { RouteLoader } from "@/shared/components/RouteLoader";

const AdminPage = dynamic(() => import("@/modules/admin/pages/AdminPage"), {
  ssr: false,
  loading: () => <RouteLoader title="Admin" href="/app/admin" />,
});

export default AdminPage;