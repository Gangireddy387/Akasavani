import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy policy | Akasavani",
  description:
    "Privacy policy for the Akasavani app and website, including data collected, use, sharing, retention, and account deletion.",
};

export default function PrivacyLayout({ children }: { children: React.ReactNode }) {
  return children;
}
