import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Delete your Akasavani account",
  description:
    "Request deletion of an Akasavani account and the profile, posts, listings, messages, and uploaded files tied to it.",
};

export default function DeleteAccountLayout({ children }: { children: React.ReactNode }) {
  return children;
}
