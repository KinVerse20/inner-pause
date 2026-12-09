"use client";

import { isBuiltInCardId, type PauseStop } from "@inner-pause/shared";

import { chakraMap } from "@/data/chakras";
import { CARD_USE, CENTRE_HEALING, centreHealing } from "@/lib/centre-healing";
import type { PauseRecord } from "@/lib/pause-storage";

// How a Pause helps, said where it matters (lib/centre-healing.ts):
// before it starts (when to use it, how to listen, what it works on) and
// while each frequency plays (what it's working on now, how that helps).

const dot = (color: string | undefined) => (
  <span className="mt-[0.4rem] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: color ?? "#C4B5FD" }} aria-hidden="true" />
);

/** On the player's "Get comfortable" screen, under the arrival lines. */
export function BeforePauseHelps({ record, stops }: { record: PauseRecord; stops: PauseStop[] | null }) {
  const cardUse = record.outcomeId && isBuiltInCardId(record.outcomeId) ? CARD_USE[record.outcomeId] : undefined;

  if (stops && stops.length > 1) {
    return (
      <section aria-label="What this Pause works on" className="mt-5 w-full max-w-[20rem] rounded-[var(--ds-radius-md)] px-4 py-3 text-left" style={{ background: "rgba(248,250,252,0.08)" }}>
        <p className="text-[0.7rem] font-semibold uppercase tracking-[0.14em]" style={{ color: "#C4B5FD" }}>
          What it works on
        </p>
        <ul className="mt-2 space-y-1.5">
          {stops.map((stop) => {
            const healing = CENTRE_HEALING[stop.chakraId];
            return (
              <li key={stop.chakraId} className="flex gap-2 text-xs leading-5" style={{ color: "var(--ds-on-navy-muted)" }}>
                {dot(chakraMap[stop.chakraId]?.color)}
                <span>
                  <span className="font-semibold" style={{ color: "var(--ds-on-navy)" }}>
                    {healing.name} {stop.hz} Hz
                  </span>{" "}
                  · {healing.healing}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    );
  }

  const healing = centreHealing(stops?.[0]?.chakraId ?? record.chakraId);
  if (!cardUse && !healing) return null;
  return (
    <section aria-label="How this Pause helps" className="mt-5 w-full max-w-[20rem] space-y-2 rounded-[var(--ds-radius-md)] px-4 py-3 text-left text-xs leading-5" style={{ background: "rgba(248,250,252,0.08)", color: "var(--ds-on-navy-muted)" }}>
      {cardUse ? (
        <>
          <p>
            <span className="font-semibold" style={{ color: "var(--ds-on-navy)" }}>
              When:{" "}
            </span>
            {cardUse.when.replace(/^For /, "for ").replace(/^./, (c) => c.toUpperCase())}
          </p>
          <p>
            <span className="font-semibold" style={{ color: "var(--ds-on-navy)" }}>
              How:{" "}
            </span>
            {cardUse.how}
          </p>
        </>
      ) : null}
      {healing ? (
        <p>
          <span className="font-semibold" style={{ color: "var(--ds-on-navy)" }}>
            How it helps:{" "}
          </span>
          {healing.helps}
        </p>
      ) : null}
    </section>
  );
}

/** While a frequency plays: what it's working on now, and how that helps. */
export function NowHealing({ chakraId }: { chakraId: string | undefined }) {
  const healing = centreHealing(chakraId);
  if (!healing) return null;
  return (
    <section key={chakraId} aria-label={`${healing.name}, what it works on`} aria-live="polite" className="ds-settle w-full max-w-[20rem] rounded-[var(--ds-radius-md)] px-4 py-2.5 text-center" style={{ background: "rgba(248,250,252,0.08)" }}>
      <p className="text-xs leading-5" style={{ color: "var(--ds-on-navy)" }}>
        <span className="font-semibold" style={{ color: "#C4B5FD" }}>
          Healing:
        </span>{" "}
        {healing.healing}
      </p>
      <p className="mt-0.5 text-xs leading-5" style={{ color: "var(--ds-on-navy-muted)" }}>
        {healing.helps}
      </p>
    </section>
  );
}
