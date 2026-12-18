"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";

const ChatCallProvider = dynamic(
  () =>
    import("@/shared/providers/ChatCallProvider").then((m) => ({
      default: m.ChatCallProvider,
    })),
  { ssr: false },
);

export function LazyChatCallProvider({ children }: { children: ReactNode }) {
  return <ChatCallProvider>{children}</ChatCallProvider>;
}