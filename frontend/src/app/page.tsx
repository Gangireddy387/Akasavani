import { Suspense } from "react";
import LandingPage from "@/modules/landing/LandingPage";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <LandingPage />
    </Suspense>
  );
}
