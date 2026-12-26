// The three daily routines (lib/routines.ts), usable on the server too.
export const ROUTINE_IDS = ["morning", "afternoon", "evening"] as const;
export type RoutineId = (typeof ROUTINE_IDS)[number];
export const isRoutineId = (value: unknown): value is RoutineId => typeof value === "string" && (ROUTINE_IDS as readonly string[]).includes(value);
