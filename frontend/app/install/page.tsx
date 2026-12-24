import type { Metadata } from "next";

import { InstallScreen } from "@/components/install-screen";

export const metadata: Metadata = {
  title: "Get the app · Inner Pause",
  description: "Pause the noise. Return to you. Try a 5-minute Calm Pause now. Sign up for 2 more free.",
};

export default function InstallPage() {
  return <InstallScreen />;
}
