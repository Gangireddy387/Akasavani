import { Suspense } from "react";
import RegisterPage from "@/modules/auth/pages/RegisterPage";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <RegisterPage />
    </Suspense>
  );
}
