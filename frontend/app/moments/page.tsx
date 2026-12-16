import { Suspense } from "react";

import { MomentsScreen } from "@/components/moments-screen";

export default function MomentsPage() {
  return (
    <Suspense>
      <MomentsScreen />
    </Suspense>
  );
}
