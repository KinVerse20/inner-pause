import type { Metadata } from "next";
import { Suspense } from "react";

import { InviteScreen } from "@/components/invite-screen";

export const metadata: Metadata = {
  title: "You're invited · Inner Pause",
  robots: { index: false },
};

export default function InvitePage() {
  return (
    <Suspense>
      <InviteScreen />
    </Suspense>
  );
}
