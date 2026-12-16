import type { Metadata } from "next";

import { FirstPauseDoneScreen } from "@/components/first-pause-done-screen";

export const metadata: Metadata = {
  title: "Your first Pause · Inner Pause",
};

export default function FirstPauseDonePage() {
  return <FirstPauseDoneScreen />;
}
