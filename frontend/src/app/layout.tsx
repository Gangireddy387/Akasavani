import type { Metadata, Viewport } from "next";
import {
  Fraunces,
  Noto_Sans_Bengali,
  Noto_Sans_Devanagari,
  Noto_Sans_Kannada,
  Noto_Sans_Tamil,
  Noto_Sans_Telugu,
  Plus_Jakarta_Sans,
} from "next/font/google";
import { AuthProvider } from "@/shared/providers/AuthProvider";
import { AppearanceProvider } from "@/shared/providers/AppearanceProvider";
import { RealtimeProvider } from "@/shared/providers/RealtimeProvider";
import { SentryRegister } from "@/shared/observability/SentryRegister";
import { PwaRegister } from "@/shared/pwa/PwaRegister";
import { AnalyticsRegister } from "@/shared/analytics/AnalyticsRegister";
import { NativeBridge } from "@/shared/native/NativeBridge";
import { ShareLinkHost } from "@/shared/components/ShareLinkHost";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta", display: "swap" });
const fraunces = Fraunces({ subsets: ["latin"], weight: ["600", "700"], variable: "--font-fraunces", display: "swap" });
const telugu = Noto_Sans_Telugu({ subsets: ["telugu"], variable: "--font-telugu", display: "swap" });
const devanagari = Noto_Sans_Devanagari({ subsets: ["devanagari"], variable: "--font-devanagari", display: "swap" });
// Browsers fetch these only when the page contains their script, so skip preloading.
const tamil = Noto_Sans_Tamil({ subsets: ["tamil"], variable: "--font-tamil", display: "swap", preload: false });
const kannada = Noto_Sans_Kannada({ subsets: ["kannada"], variable: "--font-kannada", display: "swap", preload: false });
const bengali = Noto_Sans_Bengali({ subsets: ["bengali"], variable: "--font-bengali", display: "swap", preload: false });
const fontVars = [
  jakarta.variable,
  fraunces.variable,
  telugu.variable,
  devanagari.variable,
  tamil.variable,
  kannada.variable,
  bengali.variable,
].join(" ");

export const metadata: Metadata = {
  title: "Akasavani — Local voices across India",
  description:
    "Hyperlocal social network for news, circles, jobs, events, and civic action — built for every district in India.",
  applicationName: "Akasavani",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    title: "Akasavani",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/brand-logo.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/icon-192.png", sizes: "192x192" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  // Keep the chat composer above the on-screen keyboard
  interactiveWidget: "resizes-content",
  themeColor: "#0a3540",
};

const appearanceBoot = `(function(){try{var ok={coastal:1,monsoon:1,harbor:1,leaf:1,classic:1,ocean:1,dusk:1,warm:1,night:1};var uid=localStorage.getItem('akasavani_appearance_account');var a=uid?localStorage.getItem('akasavani_appearance:'+uid):null;if(!ok[a])a=localStorage.getItem('akasavani_appearance');var s=uid?localStorage.getItem('akasavani_scheme:'+uid):null;if(s!=='dark'&&s!=='light')s=localStorage.getItem('akasavani_scheme');document.documentElement.setAttribute('data-appearance',ok[a]?a:'coastal');document.documentElement.setAttribute('data-scheme',s==='dark'?'dark':'light');var l=localStorage.getItem('akasavani_locale');document.documentElement.lang=/^(te|hi|ta|kn|mr|bn)$/.test(l||'')?l:'en';}catch(e){document.documentElement.setAttribute('data-appearance','coastal');document.documentElement.setAttribute('data-scheme','light');}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-appearance="coastal"
      data-scheme="light"
      className={fontVars}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: appearanceBoot }} />
      </head>
      <body>
        <AppearanceProvider>
          <AuthProvider>
            <RealtimeProvider>
              <PwaRegister />
              <SentryRegister />
              <AnalyticsRegister />
              <NativeBridge />
              <ShareLinkHost />
              {children}
            </RealtimeProvider>
          </AuthProvider>
        </AppearanceProvider>
      </body>
    </html>
  );
}
