import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import { Analytics } from "@vercel/analytics/react";
import MusicProvider from "@/components/MusicProvider";
import PushNotificationModal from "@/components/PushNotificationModal";
import PageViewTracker from "@/components/PageViewTracker";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL || "https://www.fcmierda.nl"
  ),
  title: "FC Mierda - Official Website",
  icons: {
    icon: "/FCMierda-team-logo.png",
    apple: "/FCMierda-team-logo.png",
  },
  manifest: "/manifest.json",
  description: "Welcome to the official website of FC Mierda. Get the latest game recaps, results, and more.",
  keywords: [
    "football",
    "soccer",
    "FC Mierda",
    "team",
    "Rotterdam football team",
    "Powerleague",
  ],
  authors: [{ name: "FC Mierda", url: "https://fc-mierda.nl" }],
  openGraph: {
    title: "FC Mierda - Official Website",
    description:
      "Follow FC Mierda for the latest news, fixtures, and results. We're the slightly below average football team from Rotterdam playing in the Powerleague.",
    url: "https://fcmierda.nl",
    siteName: "FC Mierda",
    images: [
      {
        url: "https://www.fcmierda.nl/_next/image?url=%2FFCMierda-team-logo.png&w=750&q=75",
        width: 1200,
        height: 630,
        alt: "FC Mierda Logo",
      },
    ],
    locale: "en_US",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#006400",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>
        <Suspense fallback={null}>
          <PageViewTracker />
        </Suspense>
        <MusicProvider>
          {children}
          <PushNotificationModal />
          <Analytics />
        </MusicProvider>
      </body>
    </html>
  );
}
