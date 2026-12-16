import type { Metadata } from "next";
import { Suspense } from "react";

import { AdminScreen } from "@/components/admin-screen";

export const metadata: Metadata = { title: "Admin · Inner Pause", robots: { index: false, follow: false } };

export default function AdminPage() {
  // The section (?section=users…) is read in the browser.
  return (
    <Suspense>
      <AdminScreen />
    </Suspense>
  );
}
