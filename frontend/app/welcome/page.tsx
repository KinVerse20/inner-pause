import type { Metadata } from "next";

import { WelcomeScreen } from "@/components/welcome-screen";

export const metadata: Metadata = {
  title: "Inner Pause · Pause the noise. Return to you.",
  description: "Short guided Pauses of sound and breath that steady you in minutes. Try a 5-minute Calm Pause now. Sign up for 2 more free.",
  openGraph: {
    title: "Inner Pause · Pause the noise. Return to you.",
    description: "Short guided Pauses of sound and breath. Try a 5-minute Calm Pause now, free.",
    images: [{ url: "/landing/og.png", width: 1200, height: 630, alt: "Inner Pause" }],
  },
};

export default function WelcomePage() {
  return <WelcomeScreen />;
}
