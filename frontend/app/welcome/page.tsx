import type { Metadata } from "next";

import { WelcomeScreen } from "@/components/welcome-screen";

export const metadata: Metadata = {
  title: "Inner Pause · Pause the noise. Return to you.",
  description: "Short guided Pauses of sound and breath that steady you in minutes. One Sleep and one Calm Pause free: no card, nothing to install.",
  openGraph: {
    title: "Inner Pause · Pause the noise. Return to you.",
    description: "Short guided Pauses of sound and breath. Your first Pause is free.",
    images: [{ url: "/landing/og.png", width: 1200, height: 630, alt: "Inner Pause" }],
  },
};

export default function WelcomePage() {
  return <WelcomeScreen />;
}
