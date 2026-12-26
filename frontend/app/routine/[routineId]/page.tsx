import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { RoutineScreen } from "@/components/routine-screen";
import { isRoutineId } from "@/lib/routine-ids";

export const metadata: Metadata = {
  title: "Inner Pause",
  robots: { index: false },
};

// A daily routine's notification opens here (lib/routines.ts): its Pause,
// made fresh, then the player at "Start".
export default async function RoutinePage({ params }: { params: Promise<{ routineId: string }> }) {
  const { routineId } = await params;
  if (!isRoutineId(routineId)) notFound();
  return <RoutineScreen routineId={routineId} />;
}
