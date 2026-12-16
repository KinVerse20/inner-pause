import type { Metadata } from "next";
import { Suspense } from "react";

import { StartScreen } from "@/components/start-screen";

export const metadata: Metadata = {
  title: "Inner Pause",
  robots: { index: false },
};

export default function StartPage() {
  return (
    <Suspense>
      <StartScreen />
    </Suspense>
  );
}
