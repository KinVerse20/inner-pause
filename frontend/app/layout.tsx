import { AnalyticsAgent } from "@/components/analytics-agent";
import { ConsentBanner } from "@/components/consent-banner";
import { IntroGate } from "@/components/intro-tour";
import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { Geist, Geist_Mono, Inter } from "next/font/google";
import { PauseSessionProvider } from "@/components/pause-session";
import { PwaRegistration } from "@/components/pwa-registration";
import { AccountInvitationGate } from "@/components/account-invitation-gate";
import { AuthSessionSync } from "@/components/auth-session-sync";
import { ContentSync } from "@/components/content-sync";
import { EntryGate } from "@/components/entry-gate";
import { JournalSyncAgent } from "@/components/journal-sync-agent";
import { ThemeApplier } from "@/components/theme-applier";
import { brandIcons } from "@/lib/brand-assets";
import { META_PIXEL_BASE_CODE } from "@/lib/meta-pixel";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Approved typeface per docs/BRAND_IDENTITY.md §5 — additive alongside the
// existing Geist variable so not-yet-rebuilt screens are unaffected. Used
// via --ds-font-sans (app/globals.css) by the new design-system screens.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "https://theinnerpause.app"),
  title: "The Inner Pause",
  applicationName: "The Inner Pause",
  description: "Guided reflective expression, emotional insight and personalised reset sessions.",
  manifest: "/manifest.webmanifest",
  openGraph: {
    title: "The Inner Pause",
    description: "A daily ritual for release, reflection and renewal.",
    images: [{ url: "/landing/og.png", width: 1200, height: 630, alt: "Inner Pause: Pause the noise. Return to you." }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "The Inner Pause",
  },
  icons: {
    icon: [
      ...brandIcons.favicons.map(({ url, size }) => ({ url, sizes: `${size}x${size}`, type: "image/png" })),
      { url: brandIcons.icon192, sizes: "192x192", type: "image/png" },
      { url: brandIcons.icon512, sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: brandIcons.apple180, sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf7f2" },
    { media: "(prefers-color-scheme: dark)", color: "#1d1b4c" },
  ],
  colorScheme: "light dark",
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${inter.variable} antialiased`}
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col bg-[var(--ds-bg)] text-[var(--ds-text)]">
        <PauseSessionProvider>
          <AuthSessionSync />
          <JournalSyncAgent />
          <ContentSync />
          <EntryGate />
          <ThemeApplier />
          {children}
          <AccountInvitationGate />
          <PwaRegistration />
          <AnalyticsAgent />
          <ConsentBanner />
          <IntroGate />
        </PauseSessionProvider>
        {/* Meta Pixel base code: always placed in <head> by beforeInteractive (lib/meta-pixel.ts). */}
        <Script id="meta-pixel" strategy="beforeInteractive">
          {META_PIXEL_BASE_CODE}
        </Script>
      </body>
    </html>
  );
}
