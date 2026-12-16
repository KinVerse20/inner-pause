import { IconLock } from "@/components/pause-icons";
import type { PauseMark } from "@/lib/trial";

/**
 * The trial's mark on a Pause (founder, 16 Dec 2026): "Free" on Sleep and
 * Calm while unused, a lock on the ones in the Pass. Sits in the top right
 * corner of a relatively positioned tile or button.
 */
export function PauseMarkBadge({ mark, className = "", inset = "0.4rem" }: { mark: PauseMark; className?: string; inset?: string }) {
  if (!mark) return null;
  // Inline, so a tile's own "position: relative" on its children doesn't win.
  const place = { position: "absolute" as const, top: inset, right: inset };
  if (mark === "free") {
    return (
      <span
        className={`${className} z-[1] rounded-full px-1.5 py-[1px] text-[0.62rem] font-semibold uppercase tracking-[0.06em]`}
        style={{ ...place, background: "var(--ds-accent)", color: "var(--ds-accent-on)" }}
      >
        Free
      </span>
    );
  }
  return (
    <span className={`${className} z-[1] grid h-6 w-6 place-items-center rounded-full`} style={{ ...place, background: "var(--ds-surface-raised)", color: "var(--ds-text-secondary)" }}>
      <IconLock className="h-3.5 w-3.5" />
      <span className="sr-only">In the Pass</span>
    </span>
  );
}
