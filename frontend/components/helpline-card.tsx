"use client";

import { needsHelpline } from "@/lib/crisis";

// Shown only when what's written says someone may be in danger from
// themselves (lib/crisis.ts): a calm card with India's free government
// helpline. It changes nothing else, and nobody is told.

export function HelplineCard({ text, dark = false }: { text: string | null | undefined; dark?: boolean }) {
  if (!needsHelpline(text)) return null;
  return (
    <section
      role="status"
      aria-label="Someone to talk to"
      className="ds-settle w-full space-y-3 rounded-[var(--ds-radius-lg)] px-4 py-4 text-left"
      style={
        dark
          ? { background: "rgba(196,181,253,0.12)", boxShadow: "inset 0 0 0 1px rgba(196,181,253,0.3)", color: "var(--ds-on-navy)" }
          : { background: "var(--ds-accent-soft)", boxShadow: "inset 0 0 0 1px var(--ds-accent)", color: "var(--ds-text)" }
      }
    >
      <div className="space-y-1.5">
        <p className="text-[1rem] font-semibold leading-6">This sounds very hard. Please don&rsquo;t face it alone.</p>
        <p className="text-[0.9rem] leading-6" style={{ color: dark ? "var(--ds-on-navy-muted)" : "var(--ds-text-secondary)" }}>
          You can talk to someone now. Tele-MANAS is a free government helpline in India. It is open day and night, in many Indian languages.
        </p>
      </div>
      <a
        href="tel:14416"
        className="ds-tap flex min-h-12 w-full items-center justify-center rounded-full text-[0.95rem] font-semibold"
        style={dark ? { background: "var(--ds-on-navy)", color: "var(--ds-navy)" } : { background: "var(--ds-accent)", color: "var(--ds-accent-on)" }}
      >
        Call Tele-MANAS: 14416
      </a>
      <p className="text-[0.8rem] leading-5" style={{ color: dark ? "var(--ds-on-navy-muted)" : "var(--ds-text-secondary)" }}>
        If you are in danger right now, call{" "}
        <a href="tel:112" className="font-semibold underline underline-offset-4">
          112
        </a>
        . Your words stay private. We have not told anyone.
      </p>
    </section>
  );
}
