"use client";

import { useEffect, useState } from "react";

import { listPauseRecords } from "@/lib/pause-storage";
import { daysLabel, streakDays, streakNote, streakOf, type Streak } from "@/lib/streak";

// The gentle streak (lib/streak.ts): on Home, and on the check in after a Pause.

/** The streak, read after the screen is up (so a Pause just finished is counted), and again when the app comes back. */
export function useStreak() {
  const [streak, setStreak] = useState<Streak | null>(null);
  useEffect(() => {
    const read = () => setStreak(streakOf(streakDays(listPauseRecords())));
    read();
    const onShow = () => {
      if (document.visibilityState === "visible") read();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, []);
  return streak;
}

const WEEKDAY = ["S", "M", "T", "W", "T", "F", "S"];

/** Home: how many days, a kind line and the last 7 days. */
export function StreakCard() {
  const streak = useStreak();
  if (!streak) return null;
  const title = streak.days > 0 ? `${daysLabel(streak.days)} streak` : "Your streak";
  const doneDays = streak.week.filter((day) => day.done).length;
  return (
    <section aria-label={`${title}. ${streakNote(streak)} ${doneDays} of the last 7 days.`} className="ds-card flex items-center gap-4 px-4 py-3.5">
      <div className="min-w-0 flex-1" aria-hidden="true">
        <p className="text-[1rem] font-semibold leading-6">{title}</p>
        <p className="text-[0.85rem] leading-5" style={{ color: "var(--ds-text-secondary)" }}>
          {streakNote(streak)}
        </p>
      </div>
      <div className="flex shrink-0 gap-1.5" aria-hidden="true">
        {streak.week.map((day, index) => {
          const today = index === streak.week.length - 1;
          return (
            <span key={day.day} className="grid justify-items-center gap-1">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{
                  background: day.done ? "var(--ds-accent)" : "transparent",
                  boxShadow: day.done ? undefined : `inset 0 0 0 1.5px ${today ? "var(--ds-accent)" : "var(--ds-border)"}`,
                }}
              />
              <span className="text-[0.62rem] leading-none" style={{ color: today ? "var(--ds-text)" : "var(--ds-text-muted)" }}>
                {WEEKDAY[new Date(`${day.day}T12:00:00`).getDay()]}
              </span>
            </span>
          );
        })}
      </div>
    </section>
  );
}

/** The check in: one quiet line, once there's a streak. */
export function StreakLine() {
  const streak = useStreak();
  if (!streak || streak.days === 0) return null;
  return (
    <p className="text-sm" style={{ color: "var(--ds-on-navy-muted)" }}>
      {streak.days === 1 ? "Day 1 of your streak." : `${daysLabel(streak.days)} streak. Well done.`}
    </p>
  );
}
