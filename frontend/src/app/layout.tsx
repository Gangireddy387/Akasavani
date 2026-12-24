import type { Metadata, Viewport } from "next";
import { AuthProvider } from "@/shared/providers/AuthProvider";
import { AppearanceProvider } from "@/shared/providers/AppearanceProvider";
import { RealtimeProvider } from "@/shared/providers/RealtimeProvider";
import { SentryRegister } from "@/shared/observability/SentryRegister";
import { PwaRegister } from "@/shared/pwa/PwaRegister";
import "./globals.css";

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

const appearanceBoot = `(function(){try{var ok={coastal:1,monsoon:1,harbor:1,leaf:1,classic:1,ocean:1,dusk:1,warm:1,night:1};var uid=localStorage.getItem('akasavani_appearance_account');var a=uid?localStorage.getItem('akasavani_appearance:'+uid):null;if(!ok[a])a=localStorage.getItem('akasavani_appearance');var s=uid?localStorage.getItem('akasavani_scheme:'+uid):null;if(s!=='dark'&&s!=='light')s=localStorage.getItem('akasavani_scheme');document.documentElement.setAttribute('data-appearance',ok[a]?a:'coastal');document.documentElement.setAttribute('data-scheme',s==='dark'?'dark':'light');var l=localStorage.getItem('akasavani_locale');document.documentElement.lang=(l==='te'||l==='hi')?l:'en';}catch(e){document.documentElement.setAttribute('data-appearance','coastal');document.documentElement.setAttribute('data-scheme','light');}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-appearance="coastal" data-scheme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: appearanceBoot }} />
        <link rel="preload" href="/fonts/fraunces-700.woff2" as="font" type="font/woff2" crossOrigin="" />
        <link rel="preload" href="/fonts/manrope-700.woff2" as="font" type="font/woff2" crossOrigin="" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,700&family=Manrope:wght@400;500;600;700&family=Noto+Sans+Telugu:wght@500;700&family=Noto+Sans+Devanagari:wght@500;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <AppearanceProvider>
          <AuthProvider>
            <RealtimeProvider>
              <PwaRegister />
              <SentryRegister />
              {children}
            </RealtimeProvider>
          </AuthProvider>
        </AppearanceProvider>
      </body>
    </html>
  );
}
