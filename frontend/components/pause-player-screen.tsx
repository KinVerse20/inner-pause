"use client";

import { useEffect, useMemo, useState, ViewTransition, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { TRIAL_DAYS } from "@inner-pause/shared";
import { guestPauseUsed } from "@/lib/guest-pause";

import { StreakLine } from "@/components/streak-card";
import { BreathCountdown, BreathingGuide, breathVisual, countVisual, ThoughtCard, useBreathCount } from "@/components/breathing-guide";
import { HelplineCard } from "@/components/helpline-card";
import { DailyCalmAsk } from "@/components/daily-calm-ask";
import { getPreferences, updatePreferences } from "@/lib/preferences-store";
import { HarmonyFormVisual } from "@/components/harmony-form-visual";
import { BeforePauseHelps, NowHealing } from "@/components/pause-helps";
import { LetItOutKept, LetItOutOffer, LetItOutPanel, type LetOutMode } from "@/components/let-it-out";
import { useVoiceTranscription } from "@/lib/use-voice-transcription";
import { IconCheck, IconChevronDown, IconClose, IconPauseGlyph, IconPencil, IconPlayGlyph, IconRestart, IconSliders, IconVolumeOff, IconVolumeOn } from "@/components/pause-icons";
import { CENTRE_NAME, formatTime, plainTitle, usePauseSession } from "@/components/pause-session";
import { chakraMap } from "@/data/chakras";
import { PlayForChoice, PlayForSheet } from "@/components/play-for-choice";
import { SoundSheet } from "@/components/sound-sheet";
import { WhyThisPausePanel } from "@/components/why-this-pause-panel";
import { haptic } from "@/lib/haptics";
import { createTellEntry, linkTellEntryToMoment, linkTellEntryToPause, NOT_ROUTED_INTERPRETATION } from "@/lib/tell-storage";
import { createMomentRecord, listMomentRecords, updateMomentRecord, type MomentRecord } from "@/lib/moment-storage";
import { computeInitialReturnToMeState } from "@/lib/return-to-me";
import { resumeAt } from "@/lib/listening";
import { getAccount } from "@/lib/account-store";
import { completePauseRecord, getPauseRecord, getPreviousCompletedPauseRecord, feedbackOfFeeling, type Feeling, type PauseFeedback } from "@/lib/pause-storage";
import { findBuiltInSound, UNDERTONE_LEVELS } from "@/lib/sound-library";
import { buildJourney, journeySchedule } from "@/lib/breath-journey";
import { useVoiceGuidance, VOICE_READY, type VoiceGender } from "@/lib/voice-guidance";
import { isOpen, lengthLabel, PLAY_FOR_OPTIONS, SHORT_PLAY_SECONDS, totalSeconds } from "@/lib/play-for";
import { rupees } from "@/lib/pass-summary";
import { usePassOffer } from "@/lib/pass-client";
import { FREE_USED, GUEST_USED_OFFER, PASS_PROMISE, SIGNUP_OFFER } from "@/lib/offer";
import { getTrial } from "@/lib/entitlements";
import { freeKindOf, freeTrialUsedUp, isFreePause, needsFreePauseCheck, pauseAccess, startTrial, trialNotStarted, type PauseAccess, type TrialRefusal } from "@/lib/trial";
import { expandName, markPageTransition } from "@/lib/view-transition";
import { track } from "@/lib/analytics";

// How long a change of centre is named in the player.
const MOVING_SECONDS = 3;

type CheckinStage = "question" | "same-options" | "not-better-options" | "acknowledged" | "guest-save";

// The player: a view of the running Pause (components/pause-session.tsx).
// Leaving it, by the chevron or by going back, keeps the Pause playing; the
// mini player above the tab bar brings you back. The X ends the Pause.
export function PausePlayerScreen() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("session");
  // A Practice day picks up where you left off (lib/listening.ts).
  const resume = searchParams.get("resume") === "1";
  // What opened this Pause (a Home tile, the nav's Pause button): the
  // player grows out of it, and shrinks back into it on the way out.
  const from = searchParams.get("from");
  const session = usePauseSession();
  const { load, release } = session;

  // Not found is decided here; the session only holds Pauses that exist.
  const [missing, setMissing] = useState(false);
  const [notBetterStreak, setNotBetterStreak] = useState(false);
  const [checkinStage, setCheckinStage] = useState<CheckinStage>("question");
  const [acknowledgedText, setAcknowledgedText] = useState("");
  // Kinverse's "Anything you want to remember?": an optional note saved to
  // the journal, linked to this Pause.
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  const [soundSheetOpen, setSoundSheetOpen] = useState(false);
  const [playForOpen, setPlayForOpen] = useState(false);
  // The breathing exercise: on stays on for the next Pause (Preferences).
  const [breathingExercise, setBreathingExercise] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBreathingExercise(Boolean(getPreferences().breathingExercise));
  }, []);
  const toggleBreathingExercise = () => {
    haptic("tap");
    const next = !breathingExercise;
    setBreathingExercise(next);
    updatePreferences({ breathingExercise: next });
  };
  const breathCount = useBreathCount(breathingExercise && session.phase === "playing" && session.playing, session.record?.id ?? "", session.elapsed);
  const [moment, setMoment] = useState<MomentRecord | null>(null);

  // No free version (docs/COMMERCIAL_PLAN.md C2): a Pause needs an account,
  // then the Pass or the free days. The one already running is never stopped.
  const [locked, setLocked] = useState<Exclude<PauseAccess, "ok"> | null>(null);
  const runningId = session.record?.id;
  // An older account's first Pause asks first: "your 3 free days start
  // now". It loads (and starts the days, on the server) only once the
  // listener says Start.
  const [confirmTrial, setConfirmTrial] = useState<{ id: string } | null>(null);
  // A newer account without the Pass: the server says whether this Pause may
  // be the free one before it loads (nothing to confirm: it just plays).
  const [checkingFree, setCheckingFree] = useState<{ id: string; offline: boolean } | null>(null);
  const [refusal, setRefusal] = useState<TrialRefusal | undefined>(undefined);
  // The free Pause this player holds: after its check in, the listener goes
  // on to the "first Pause done" screen (install, then the Pass).
  const [freePauseId, setFreePauseId] = useState<string | null>(null);

  // A new account confirms its email before the free Pause: to the code, then back here.
  const confirmEmailFirst = (id: string) => {
    markPageTransition("hold");
    router.replace(`/auth?mode=verify&redirectTo=${encodeURIComponent(`/pause/player?session=${id}`)}`);
  };

  const checkFreePause = (id: string) => {
    setCheckingFree({ id, offline: false });
    void startTrial(id, freeKindOf(getPauseRecord(id))).then(({ result, reason }) => {
      if (result === "offline") {
        setCheckingFree({ id, offline: true });
        return;
      }
      setCheckingFree(null);
      if (result === "sign-in") {
        setLocked("sign-in");
        return;
      }
      if (result === "used-up" && reason === "verify-email") {
        confirmEmailFirst(id);
        return;
      }
      if (result === "used-up") {
        setRefusal(reason);
        setLocked("pass");
        return;
      }
      const found = getPauseRecord(id);
      if (!found) return;
      if (isFreePause(found)) {
        setFreePauseId(id);
        track("free_pause_started");
      }
      load(found.id, resume ? { resumeAt: resumeAt(found) } : undefined);
    });
  };

  // One-time read from localStorage on mount or id change.
  useEffect(() => {
    const found = sessionId ? getPauseRecord(sessionId) : undefined;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMissing(!found);
    if (!found) return;
    const access = runningId === found.id ? "ok" : pauseAccess(found);
    setLocked(access === "ok" ? null : access);
    if (access !== "ok") return;
    if (runningId !== found.id && trialNotStarted()) {
      setConfirmTrial({ id: found.id });
      return;
    }
    setConfirmTrial(null);
    if (runningId !== found.id && needsFreePauseCheck()) {
      checkFreePause(found.id);
    } else {
      if (runningId === found.id && isFreePause(found)) setFreePauseId(found.id);
      load(found.id, resume ? { resumeAt: resumeAt(found) } : undefined);
    }
    // The Moment this Pause belongs to, if any (for letting it out first).
    setMoment(listMomentRecords().find((item) => item.linkedPauseRecordId === found.id) ?? null);
    setNotBetterStreak(getPreviousCompletedPauseRecord(found.id)?.feedback === "not-better");
    // runningId is read once per Pause opened, not followed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, resume, load]);

  // Leaving the player keeps a started Pause playing; one that never
  // started, or is already checked in, is let go.
  useEffect(() => () => release(), [release]);

  const record = session.record && session.record.id === sessionId ? session.record : null;

  // Moving to the next centre: its first three seconds say so ("Moving to Heart · 639 Hz").
  // Each step of the Pause opens at its top, even if the one before was scrolled.
  const shownPhase = session.phase;
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [shownPhase]);
  const movingTo = session.stops && session.stopStartsAt > 0 && session.phase === "playing" && session.elapsed - session.stopStartsAt < MOVING_SECONDS ? session.stopIndex : null;
  const { phase, elapsed, playing, muted, audioError, frequencyOn, undertone, builtIn } = session;
  const builtInSound = builtIn ? findBuiltInSound(session.builtInSoundId ?? record?.builtInSoundId) : undefined;

  // The guided journey (lib/breath-journey.ts): the Pause's own words are
  // what it says while resting, so there's one voice, not two. With the
  // guided voice on, a soft voice reads each line as it appears, and the
  // written lines step back, so it can be followed with eyes closed.
  // A longer Pause is guided for its first 10 minutes, then left to the music.
  const cues = record?.playbackCues;
  const long = Boolean(record && session.canChooseLength && totalSeconds(record) > SHORT_PLAY_SECONDS);
  const guidedSeconds = long ? SHORT_PLAY_SECONDS : (record?.durationSeconds ?? 0);
  const journey = useMemo(
    () => (cues ? buildJourney(guidedSeconds, cues.slice(0, -1).map((cue) => cue.lines[0]).filter(Boolean), { staysResting: long }) : []),
    [cues, guidedSeconds, long],
  );
  const voiceSchedule = useMemo(() => journeySchedule(journey), [journey]);
  const [voiceOn, setVoiceOn] = useState(true);
  const [voiceGender, setVoiceGender] = useState<VoiceGender>("female");
  useEffect(() => {
    const preferences = getPreferences();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVoiceOn(preferences.soundVoiceGuidanceEnabled !== false);
    setVoiceGender(preferences.voiceGender ?? "female");
  }, []);
  const toggleVoiceGender = () => {
    haptic("tap");
    const next: VoiceGender = voiceGender === "female" ? "male" : "female";
    setVoiceGender(next);
    updatePreferences({ voiceGender: next });
  };
  const toggleVoice = () => {
    haptic("tap");
    const next = !voiceOn;
    setVoiceOn(next);
    updatePreferences({ soundVoiceGuidanceEnabled: next });
  };
  useVoiceGuidance({ schedule: voiceSchedule, elapsed, playing: phase === "playing" && playing && !muted && !breathCount, enabled: voiceOn, gender: voiceGender });

  // Every Moment (coming up, happening now, just happened) offers letting it
  // out, inside the Pause that's already running. What was let out stays on
  // screen afterwards (letting it out is half of settling), with Add more.
  const [letOut, setLetOut] = useState<LetOutMode | null>(null);
  const momentMode = moment?.mode ?? record?.momentMode;
  const letOutKept = moment?.expression?.trim() ?? "";
  const offerLetOut = phase === "playing" && Boolean(momentMode);

  // What was let out stays with the Moment: in the journal, and as the
  // words on its polaroid in Journey. Nothing is analysed.
  // The microphone for letting it out. Speak starts it inside the tap.
  const voice = useVoiceTranscription();
  const openLetOut = (mode: LetOutMode) => {
    setLetOut(mode);
    if (mode === "speak") voice.start();
  };

  const keepWhatWasLetOut = (text: string, source: LetOutMode) => {
    setLetOut(null);
    voice.stop();
    if (!text || !record || !momentMode) return;
    const entry = createTellEntry({ text, source, chips: [], interpretation: NOT_ROUTED_INTERPRETATION, momentMode });
    linkTellEntryToPause(entry.id, record.id);
    if (moment) {
      const current = listMomentRecords().find((item) => item.id === moment.id) ?? moment;
      const updated = updateMomentRecord(moment.id, { expression: current.expression ? `${current.expression}

${text}` : text });
      linkTellEntryToMoment(entry.id, moment.id);
      if (updated) setMoment(updated);
    } else {
      // Begun without naming the moment: what you let out makes it one.
      const created = createMomentRecord({
        mode: momentMode,
        situationId: null,
        situationLabel: null,
        linkedPauseRecordId: record.id,
        expression: text,
        returnToMe: computeInitialReturnToMeState(momentMode, true),
      });
      linkTellEntryToMoment(entry.id, created.id);
      setMoment(created);
    }
  };

  // Leaving shrinks the player back into what opened it, with the page
  // you return to already in place beneath it (lib/view-transition.ts).
  const leaveTo = (destination: string) => {
    markPageTransition("hold");
    router.push(destination);
  };

  // Minimise: back to where you were, the Pause carries on.
  const minimise = () => {
    haptic("tap");
    leaveTo(session.backTo);
  };

  const finalizeAndLeave = (message: string, destination = "/") => {
    setAcknowledgedText(message);
    setCheckinStage("acknowledged");
    session.finish();
    window.setTimeout(() => leaveTo(destination), 1400);
  };

  const handleTopChoice = (feedback: PauseFeedback, feeling?: Feeling) => {
    if (!record) return;
    haptic("success");
    saveNote();
    completePauseRecord(record.id, feedback, feeling);
    // Signed out (the guest Pause): why to sign up, with a quiet way out.
    if (!getAccount()) {
      session.finish();
      setCheckinStage("guest-save");
      return;
    }
    // The last free Pause of the trial: on to what comes next (install,
    // then the Pass).
    if (freePauseId === record.id && freeTrialUsedUp()) {
      finalizeAndLeave(feedback === "better" ? "Good to hear that." : "Thank you for telling us.", "/first-pause-done");
      return;
    }
    // A Pause inside a flow (a Practice day) always returns to that flow,
    // whatever the answer: the flow carries the next step.
    if (record.returnTo && record.pauseType === "practice") {
      finalizeAndLeave(feedback === "better" ? "Good to hear that." : "Thank you for telling us.", record.returnTo);
      return;
    }
    if (feedback === "better") {
      finalizeAndLeave("Good to hear that.", record.returnTo ?? "/");
      return;
    }
    session.finish();
    if (feedback === "same") {
      setCheckinStage("same-options");
      return;
    }
    setCheckinStage("not-better-options");
  };

  const saveNote = () => {
    if (!record || !note.trim()) return;
    const entry = createTellEntry({ text: note.trim(), source: "write", chips: [], interpretation: NOT_ROUTED_INTERPRETATION });
    linkTellEntryToPause(entry.id, record.id);
    setNote("");
  };

  const handleSkip = () => {
    if (!record) return;
    saveNote();
    completePauseRecord(record.id, undefined);
    session.finish();
    if (!getAccount()) {
      if (checkinStage === "guest-save") leaveTo("/");
      else setCheckinStage("guest-save");
      return;
    }
    leaveTo(freePauseId === record.id && freeTrialUsedUp() ? "/first-pause-done" : (record.returnTo ?? "/"));
  };

  if (missing) {
    return (
      <PlayerFrame from={from}>
        <div className="grid flex-1 place-items-center text-center">
          <div className="grid justify-items-center gap-4">
            <p className="text-base" style={{ color: "var(--ds-on-navy)" }}>We couldn&rsquo;t find that Pause.</p>
            <NavyButton onClick={() => leaveTo("/")}>Back to Home</NavyButton>
          </div>
        </div>
      </PlayerFrame>
    );
  }

  if (checkingFree) {
    return (
      <PlayerFrame from={from}>
        <div className="grid flex-1 place-items-center text-center">
          <div className="grid max-w-[19rem] justify-items-center">
            <HarmonyFormVisual playing={false} dark className="ds-breathe w-[min(44vw,12rem)] opacity-70" />
            {checkingFree.offline ? (
              <>
                <p role="status" className="mt-8 text-sm leading-6" style={{ color: "var(--ds-on-navy-muted)" }}>
                  We couldn&rsquo;t reach Inner Pause. Check your connection and try again.
                </p>
                <NavyButton onClick={() => checkFreePause(checkingFree.id)} className="mt-6 px-8">
                  Try again
                </NavyButton>
                <button type="button" onClick={() => leaveTo(session.backTo)} className="ds-tap mt-3 min-h-11 px-4 text-sm font-medium underline underline-offset-4" style={{ color: "var(--ds-on-navy-muted)" }}>
                  Not now
                </button>
              </>
            ) : (
              <p className="sr-only">Preparing your Pause</p>
            )}
          </div>
        </div>
      </PlayerFrame>
    );
  }

  if (confirmTrial) {
    return (
      <PlayerFrame from={from}>
        <TrialConfirm
          onStart={async () => {
            const { result, reason } = await startTrial(confirmTrial.id);
            if (result === "ok") track("trial_started");
            if (result === "offline") return false;
            if (result === "used-up" && reason === "verify-email") confirmEmailFirst(confirmTrial.id);
            else if (result === "used-up") setLocked("pass");
            else if (result === "sign-in") setLocked("sign-in");
            else {
              const found = getPauseRecord(confirmTrial.id);
              if (found) load(found.id, resume ? { resumeAt: resumeAt(found) } : undefined);
            }
            setConfirmTrial(null);
            return true;
          }}
          onBack={() => leaveTo(session.backTo)}
        />
      </PlayerFrame>
    );
  }

  if (locked) {
    return (
      <PlayerFrame from={from}>
        <TrialGate need={locked} reason={refusal} sessionId={sessionId ?? ""} onBack={() => leaveTo(session.backTo)} onPass={() => leaveTo("/profile/pass")} />
      </PlayerFrame>
    );
  }

  if (!record) {
    return (
      <PlayerFrame from={from}>
        <div className="grid flex-1 place-items-center">
          <HarmonyFormVisual playing={false} dark className="ds-breathe w-[min(44vw,12rem)] opacity-70" />
          <p className="sr-only">Preparing your Pause</p>
        </div>
      </PlayerFrame>
    );
  }

  // Until it's stopped there's no end to fill towards: the ring shows this chakra's turn, if there are several.
  const open = isOpen(record);
  // Ended before its time: say how long it really played, not the planned length.
  const endedEarly = elapsed < totalSeconds(record) - 5;
  const progress =
    phase === "checkin" || phase === "closing"
      ? 1
      : open
        ? session.stopSeconds
          ? Math.min(1, (elapsed - session.stopStartsAt) / session.stopSeconds)
          : 0
        : Math.min(1, elapsed / record.durationSeconds);
  const playForLabel = open ? "Until I stop" : (PLAY_FOR_OPTIONS.find((option) => option.id === record.playFor)?.label ?? lengthLabel(record.durationSeconds));
  const closingCue = record.playbackCues[record.playbackCues.length - 1];
  const breath = breathCount ? countVisual(breathCount) : breathVisual(journey, elapsed, phase === "playing" && playing);
  // A Pause for feelings names the centre playing now and who it's for.
  const stops = session.stops;
  const stop = stops ? stops[session.stopIndex] : record.blocks?.[0];
  const centre = stop ? `${CENTRE_NAME[stop.chakraId]} · ${stop.hz} Hz` : null;
  const subtitle =
    movingTo !== null && stops ? `Moving to ${CENTRE_NAME[stops[movingTo].chakraId]} · ${stops[movingTo].hz} Hz` : (centre ?? [record.chakraName, record.frequencyLabel].filter(Boolean).join(" · "));
  const centreColor = stops ? chakraMap[stops[session.stopIndex].chakraId]?.color : undefined;
  const centreChakra = chakraMap[stop?.chakraId ?? record.chakraId];

  return (
    <PlayerFrame from={from}>
      <header className="grid grid-cols-[2.75rem_1fr_2.75rem] items-center gap-2">
        <button
          type="button"
          onClick={phase === "checkin" ? handleSkip : session.endEarly}
          aria-label={phase === "checkin" ? "Close" : "End Pause"}
          className="ds-tap grid h-11 w-11 place-items-center rounded-full"
          style={{ color: "var(--ds-on-navy-muted)" }}
        >
          <IconClose className="h-5 w-5" />
        </button>
        <div className="min-w-0 text-center">
          <p className="truncate text-sm font-semibold" style={{ color: "var(--ds-on-navy)" }}>
            {plainTitle(record.title)}
          </p>
          {subtitle ? (
            <p key={subtitle} className={`ds-caption truncate ${movingTo !== null ? "ds-settle" : ""}`} style={{ color: movingTo !== null ? "var(--ds-on-navy)" : "var(--ds-on-navy-muted)" }}>
              {subtitle}
            </p>
          ) : null}
          {stop && stop.feelings.length > 0 && phase !== "checkin" ? (
            <p className="ds-caption truncate" style={{ color: "var(--ds-on-navy-muted)" }}>
              for: {stop.feelings.join(" · ")}
            </p>
          ) : null}
          {stops && phase !== "checkin" ? <StopDots stops={stops} current={session.stopIndex} /> : null}
          {freePauseId === record.id && phase !== "checkin" ? (
            <p className="ds-caption mt-1 font-semibold" style={{ color: "#C4B5FD" }}>
              {getAccount() ? `Free Pause ${freeKindOf(record) === "calm" ? 2 : 1} of 2` : "Your free 5-minute Pause"}
            </p>
          ) : null}
        </div>
        {phase === "playing" || (phase === "transition" && playing) ? (
          <button
            type="button"
            onClick={minimise}
            aria-label="Keep playing and go back"
            className="ds-tap grid h-11 w-11 place-items-center rounded-full"
            style={{ color: "var(--ds-on-navy-muted)" }}
          >
            <IconChevronDown className="h-5 w-5" />
          </button>
        ) : (
          <span className="h-11 w-11" aria-hidden="true" />
        )}
      </header>

      {phase === "transition" ? (
        <div className="grid flex-1 place-items-center text-center">
          <div className="grid justify-items-center">
            <div className="harmony-breath harmony-breath--rest">
              <HarmonyFormVisual playing={false} dark className="ds-breathe w-[min(56vw,16rem,26dvh)]" />
            </div>
            <div className="mt-6 max-w-[18rem] space-y-1.5">
              {record.arrivalGuidance.map((line, index) => (
                <p
                  key={index}
                  className={index === 0 ? "text-lg font-semibold" : "text-sm leading-6"}
                  style={{ color: index === 0 ? "var(--ds-on-navy)" : "var(--ds-on-navy-muted)" }}
                >
                  {line}
                </p>
              ))}
            </div>
            <div className="flex justify-center">
              <BeforePauseHelps record={record} stops={stops ?? (record.blocks && record.blocks.length > 0 ? record.blocks : null)} />
            </div>
            {record.requiresArrive ? (
              <NavyButton onClick={session.begin} className="mt-6 px-8">
                {/* A daily routine opens from its notification: one tap to start the sound. */}
                {record.pauseType === "routine" ? "Start" : <>I&rsquo;m ready</>}
              </NavyButton>
            ) : null}
            {session.canChooseLength ? (
              <div className="mt-6 w-full max-w-[18rem]">
                <p className="ds-label mb-2 uppercase" style={{ color: "var(--ds-on-navy-muted)" }}>
                  Play for
                </p>
                <PlayForChoice value={record.playFor} onChoose={session.choosePlayFor} />
              </div>
            ) : null}
            {/* What you'll hear, set before you begin if you like (never a step you must take). */}
            {builtIn && builtInSound ? (
              <button
                type="button"
                onClick={() => {
                  haptic("tap");
                  setSoundSheetOpen(true);
                }}
                aria-haspopup="dialog"
                className="ds-tap mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-[0.85rem]"
                style={{ color: "var(--ds-on-navy-muted)" }}
              >
                <IconSliders className="h-3.5 w-3.5" />
                {builtInSound.label} · {builtInSound.generated ? (UNDERTONE_LEVELS.find((level) => level.id === undertone)?.label ?? "Balanced") : frequencyOn ? `${UNDERTONE_LEVELS.find((level) => level.id === undertone)?.label ?? "Balanced"} tone` : "no tone"}
                <span className="font-semibold" style={{ color: "#C4B5FD" }}>
                  Change
                </span>
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {phase === "playing" ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
          {/* A Moment's Pause: letting it out sits first, in view while you listen. */}
          {offerLetOut ? (letOutKept ? <LetItOutKept text={letOutKept} onOpen={openLetOut} /> : <LetItOutOffer onOpen={openLetOut} />) : null}
          {offerLetOut && letOutKept ? (
            <div className="w-full max-w-[22rem]">
              <HelplineCard text={letOutKept} dark />
            </div>
          ) : null}

          <div className="relative grid place-items-center">
            {/* Several centres: a soft glow in the colour of the one playing, drifting to the next. */}
            {centreColor ? (
              <span
                className="pointer-events-none absolute inset-[8%] rounded-full blur-3xl"
                style={{ backgroundColor: centreColor, opacity: 0.32, transition: "background-color 3s ease" }}
                aria-hidden="true"
              />
            ) : null}
            <div className={`harmony-breath ${breath.className}`} style={{ transitionDuration: `${breath.seconds}s` }}>
              <HarmonyFormVisual playing={playing} progress={progress} dark progressColor={centreColor} className="w-[min(68vw,19rem)]" />
            </div>
          </div>

          {breathCount ? <BreathCountdown count={breathCount} /> : <BreathingGuide journey={journey} elapsed={elapsed} playing={playing} listening={VOICE_READY && voiceOn && !muted} />}

          <p className="ds-caption ds-num" style={{ color: "var(--ds-on-navy-muted)" }}>
            {open ? `${formatTime(elapsed)} · plays until you stop` : `${formatTime(elapsed)} · ${formatTime(Math.max(0, record.durationSeconds - elapsed))} left`}
          </p>

          {/* What this frequency is working on now, and how it helps. */}
          {movingTo === null ? <NowHealing chakraId={stop?.chakraId ?? record.chakraId} /> : null}

          {audioError ? (
            <p role="status" className="max-w-[18rem] text-xs leading-5" style={{ color: "#F2B8B0" }}>
              The sound did not load. Tap play to try again.
            </p>
          ) : null}

          <div className="flex items-center justify-center gap-5">
            <button
              type="button"
              onClick={session.restart}
              aria-label="Start this Pause again"
              className="ds-tap grid h-12 w-12 place-items-center rounded-full"
              style={{ background: "rgba(248,250,252,0.1)", color: "var(--ds-on-navy)" }}
            >
              <IconRestart className="h-[1.1rem] w-[1.1rem]" />
            </button>

            <button
              type="button"
              onClick={session.togglePlayback}
              aria-label={playing ? "Pause" : audioError ? "Try playing again" : "Play"}
              className="ds-tap grid h-[4.5rem] w-[4.5rem] place-items-center rounded-full"
              style={{ background: "var(--ds-on-navy)", color: "var(--ds-navy)", boxShadow: "0 10px 30px rgba(0,0,0,0.28)" }}
            >
              {playing ? <IconPauseGlyph className="h-7 w-7" /> : <IconPlayGlyph className="ml-0.5 h-7 w-7" />}
            </button>

            {builtIn ? (
              <button
                type="button"
                onClick={() => {
                  haptic("tap");
                  setSoundSheetOpen(true);
                }}
                aria-label="Sound"
                aria-haspopup="dialog"
                aria-expanded={soundSheetOpen}
                className="ds-tap grid h-12 w-12 place-items-center rounded-full"
                style={{ background: muted ? "rgba(248,250,252,0.22)" : "rgba(248,250,252,0.1)", color: "var(--ds-on-navy)" }}
              >
                {muted ? <IconVolumeOff className="h-[1.1rem] w-[1.1rem]" /> : <IconSliders className="h-[1.1rem] w-[1.1rem]" />}
              </button>
            ) : (
              <button
                type="button"
                onClick={session.toggleMute}
                aria-label={muted ? "Turn sound on" : "Mute"}
                aria-pressed={muted}
                className="ds-tap grid h-12 w-12 place-items-center rounded-full"
                style={{
                  background: muted ? "rgba(248,250,252,0.22)" : "rgba(248,250,252,0.1)",
                  color: "var(--ds-on-navy)",
                }}
              >
                {muted ? <IconVolumeOff className="h-[1.1rem] w-[1.1rem]" /> : <IconVolumeOn className="h-[1.1rem] w-[1.1rem]" />}
              </button>
            )}
          </div>

          {/* The old player's two controls, under Play: on to the next centre, or end here. */}
          <div className="-mt-1 flex items-center justify-center gap-2">
            <PillButton onClick={session.skipFrequency} label={stops && (open || session.stopIndex < stops.length - 1) ? `Skip to ${CENTRE_NAME[stops[(session.stopIndex + 1) % stops.length].chakraId]}` : "Skip frequency, end this Pause"}>
              Skip frequency
            </PillButton>
            <PillButton onClick={session.endEarly}>End session</PillButton>
          </div>
          <div className="-mt-2 flex flex-wrap items-center justify-center gap-2">
            <PillButton onClick={toggleBreathingExercise} pressed={breathingExercise}>
              {breathingExercise ? "Back to the guide" : "Breathing exercise · 4 in, 6 out"}
            </PillButton>
            {VOICE_READY && !breathingExercise ? (
              <PillButton onClick={toggleVoice} pressed={voiceOn} label={voiceOn ? "Guided voice on. Tap to turn it off" : "Guided voice off. Tap to turn it on"}>
                {voiceOn ? "Guided voice on" : "Guided voice off"}
              </PillButton>
            ) : null}
            {VOICE_READY && !breathingExercise && voiceOn ? (
              <PillButton onClick={toggleVoiceGender} label={voiceGender === "female" ? "Female voice. Tap for the male voice" : "Male voice. Tap for the female voice"}>
                {voiceGender === "female" ? "Female voice" : "Male voice"}
              </PillButton>
            ) : null}
            {session.canChooseLength ? (
              <PillButton
                onClick={() => {
                  haptic("tap");
                  setPlayForOpen(true);
                }}
                label={`Play for: ${playForLabel}. Tap to change`}
              >
                Play for: {playForLabel}
              </PillButton>
            ) : null}
          </div>

          {builtInSound ? (
            <p className="ds-caption -mt-2" style={{ color: "var(--ds-on-navy-muted)" }}>
              {builtInSound.label}
              {builtInSound.headphoneOnly ? " · best with headphones" : ""}
            </p>
          ) : null}

          {/* No gap of its own: the thought card folds away between thoughts. */}
          <div className="-mt-5 flex w-full justify-center">
            <ThoughtCard journey={journey} elapsed={elapsed} playing={playing && !breathCount} listening={VOICE_READY && voiceOn && !muted} />
          </div>

          <WhyThisPausePanel
            input={{
              chakraName: centreChakra?.name ?? record.chakraName,
              traditionalAssociation: centreChakra?.meaning ?? record.traditionalAssociation,
              frequencyLabel: centreChakra?.frequencyLabel ?? record.frequencyLabel,
              intentLabel: record.intentLabel,
            }}
            dark
            readMore
          />

        </div>
      ) : null}

      {phase === "closing" ? (
        <div className="grid flex-1 place-items-center text-center">
          <div className="grid justify-items-center">
            <div className="harmony-breath harmony-breath--rest">
              <HarmonyFormVisual playing={false} progress={1} dark className="w-[min(68vw,19rem)]" />
            </div>
            <p className="ds-settle mt-8 max-w-[17rem] text-[0.95rem] leading-6" style={{ color: "var(--ds-on-navy)" }}>
              {closingCue?.lines[0] ?? "Take a moment before you go."}
            </p>
          </div>
        </div>
      ) : null}

      {phase === "checkin" ? (
        <div className="grid flex-1 place-items-center text-center">
          {checkinStage === "acknowledged" ? (
            <div className="ds-settle grid justify-items-center gap-5">
              <CompletionGlow />
              <p className="text-lg font-semibold" style={{ color: "var(--ds-on-navy)" }}>
                {acknowledgedText}
              </p>
            </div>
          ) : checkinStage === "question" ? (
            <div className="ds-settle grid w-full max-w-[22rem] justify-items-center gap-6">
              <CompletionGlow />
              <div className="space-y-2">
                <h1 className="ds-h1" style={{ color: "var(--ds-on-navy)" }}>
                  Welcome back.
                </h1>
                <p className="inline-flex items-center gap-1.5 text-sm" style={{ color: "var(--ds-on-navy-muted)" }}>
                  <IconCheck className="h-4 w-4" />
                  {open || long || endedEarly ? `You listened for ${elapsed < 60 ? "less than 1 min" : lengthLabel(elapsed)}` : `${Math.max(1, Math.round(record.durationSeconds / 60))} minute Pause`}
                </p>
                <StreakLine />
              </div>
              <div className="w-full space-y-3">
                <FeelingSlider onDone={(feeling) => handleTopChoice(feedbackOfFeeling(feeling), feeling)} />
              </div>
              {noteOpen ? (
                <label className="ds-settle block w-full text-left">
                  <span className="ds-caption" style={{ color: "var(--ds-on-navy-muted)" }}>
                    Saved privately to your journal
                  </span>
                  <textarea
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="What are you thinking or feeling?"
                    rows={3}
                    autoFocus
                    className="mt-1.5 w-full resize-none rounded-[var(--ds-radius-md)] px-4 py-3 text-[0.95rem] leading-6 outline-none"
                    style={{ background: "rgba(248,250,252,0.08)", color: "var(--ds-on-navy)", border: "1px solid rgba(248,250,252,0.16)" }}
                  />
                  <span className="mt-3 block">
                    <HelplineCard text={note} dark />
                  </span>
                </label>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    haptic("tap");
                    setNoteOpen(true);
                  }}
                  className="ds-tap inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-medium"
                  style={{ color: "#C4B5FD" }}
                >
                  <IconPencil className="h-4 w-4" />
                  Add a few words
                </button>
              )}
              <button
                type="button"
                onClick={handleSkip}
                className="ds-tap inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium"
                style={{ color: "var(--ds-on-navy-muted)" }}
              >
                Skip for now
              </button>
              {!momentMode ? <DailyCalmAsk /> : null}
            </div>
          ) : checkinStage === "guest-save" ? (
            <GuestSave onSignUp={() => leaveTo(GUEST_SIGNUP)} onLater={() => leaveTo("/")} />
          ) : checkinStage === "same-options" ? (
            <div className="ds-settle w-full max-w-[20rem] space-y-4">
              <p className="text-base font-medium" style={{ color: "var(--ds-on-navy)" }}>What would help?</p>
              <div className="flex flex-col gap-2.5">
                <CheckinButton label="Try another Pause" onClick={() => finalizeAndLeave("Let's find another Pause.", "/")} wide />
                <CheckinButton label="Tell Inner Pause what's still going on" onClick={() => finalizeAndLeave("Tell Inner Pause what's on your mind.", "/tell")} wide />
              </div>
            </div>
          ) : (
            <div className="ds-settle w-full max-w-[20rem] space-y-4">
              <p className="text-base font-medium" style={{ color: "var(--ds-on-navy)" }}>
                {notBetterStreak ? "Let's try something else this time." : "That's okay. What would help?"}
              </p>
              <div className="flex flex-col gap-2.5">
                <CheckinButton label="Tell Inner Pause what's going on" onClick={() => finalizeAndLeave("Tell Inner Pause what's on your mind.", "/tell")} wide />
                {!notBetterStreak ? (
                  <CheckinButton label="Try a different Pause" onClick={() => finalizeAndLeave("Let's find a different Pause.", "/")} wide />
                ) : null}
              </div>
            </div>
          )}
        </div>
      ) : null}

      {letOut && momentMode ? (
        <LetItOutPanel
          mode={letOut}
          voice={voice}
          prompt={
            momentMode === "before"
              ? "Say or write what you think about it. Only you can read this."
              : momentMode === "during"
                ? "Say or write what is happening. Only you can read this."
                : "Say or write how you feel. Only you can read this."
          }
          onClose={keepWhatWasLetOut}
        />
      ) : null}

      {playForOpen && phase === "playing" ? <PlayForSheet value={record.playFor} elapsed={elapsed} onChoose={session.choosePlayFor} onClose={() => setPlayForOpen(false)} /> : null}

      {soundSheetOpen && builtIn ? (
        <SoundSheet
          currentId={session.builtInSoundId ?? record.builtInSoundId!}
          tone={frequencyOn ? undertone : "off"}
          level={undertone}
          frequencyHz={session.pauseHz}
          frequencyLabel={stop ? `${stop.hz} Hz` : (record.frequencyLabel ?? null)}
          muted={muted}
          onChoose={session.chooseSound}
          onTone={session.chooseTone}
          onToggleMute={session.toggleMute}
          severalFrequencies={Boolean(session.stops)}
          onClose={() => setSoundSheetOpen(false)}
        />
      ) : null}

    </PlayerFrame>
  );
}

// A Pause with several centres: one dot each, the one playing lit in its colour.
function StopDots({ stops, current }: { stops: Array<{ chakraId: keyof typeof CENTRE_NAME }>; current: number }) {
  return (
    <ol className="mt-2 flex items-center justify-center gap-2.5" aria-label={`Centre ${current + 1} of ${stops.length}: ${stops.map((item) => CENTRE_NAME[item.chakraId]).join(", then ")}`}>
      {stops.map((item, index) => {
        const color = chakraMap[item.chakraId]?.color ?? "#C4B5FD";
        const lit = index === current;
        return (
          <li key={item.chakraId} aria-hidden="true">
            <span
              className="block rounded-full"
              style={{
                width: lit ? 10 : 7,
                height: lit ? 10 : 7,
                background: index <= current ? color : "transparent",
                boxShadow: lit ? `0 0 0 4px color-mix(in srgb, ${color} 30%, transparent), 0 0 14px ${color}` : index > current ? `inset 0 0 0 1.5px ${color}` : "none",
                opacity: index < current ? 0.5 : 1,
                transition: "all 600ms ease",
              }}
            />
          </li>
        );
      })}
    </ol>
  );
}

function NavyButton({ children, onClick, className = "" }: { children: ReactNode; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`ds-tap inline-flex min-h-12 items-center justify-center rounded-full px-6 text-[0.95rem] font-semibold ${className}`}
      style={{ background: "var(--ds-on-navy)", color: "var(--ds-navy)" }}
    >
      {children}
    </button>
  );
}

// Before the first Pause on a new account: say plainly that it starts the
// free days, and let them choose. Started on the server when they press Start.
function TrialConfirm({ onStart, onBack }: { onStart: () => Promise<boolean>; onBack: () => void }) {
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  return (
    <div className="grid flex-1 place-items-center text-center">
      <div className="grid max-w-[19rem] justify-items-center">
        <HarmonyFormVisual playing={false} dark className="ds-breathe w-[min(44vw,11rem)] opacity-80" />
        <p className="mt-8 text-xs font-semibold uppercase tracking-[0.12em]" style={{ color: "#C4B5FD" }}>
          Your free trial
        </p>
        <h1 className="mt-2 text-xl font-semibold">Start your {TRIAL_DAYS} free days?</h1>
        <p className="mt-2 text-sm leading-6" style={{ color: "var(--ds-on-navy-muted)" }}>
          Your {TRIAL_DAYS} free days start with this Pause. You can use everything in the app until they end.
        </p>
        {offline ? (
          <p role="status" className="mt-3 text-xs leading-5" style={{ color: "#F2B8B0" }}>
            We couldn&rsquo;t reach Inner Pause. Check your connection and try again.
          </p>
        ) : null}
        <NavyButton
          onClick={() => {
            if (busy) return;
            haptic("tap");
            setBusy(true);
            setOffline(false);
            void onStart().then((started) => {
              if (!started) {
                setOffline(true);
                setBusy(false);
              }
            });
          }}
          className="mt-8 px-8"
        >
          {busy ? "Starting" : "Start my free days"}
        </NavyButton>
        <button type="button" onClick={onBack} className="ds-tap mt-3 min-h-11 px-4 text-sm font-medium underline underline-offset-4" style={{ color: "var(--ds-on-navy-muted)" }}>
          Not now
        </button>
      </div>
    </div>
  );
}

// Before a Pause can start: sign in (the trial belongs to an account), or,
// with the trial used, the Pass. Calm, one clear way on, and a way back.
function TrialGate({
  need,
  reason,
  sessionId,
  onBack,
  onPass,
}: {
  need: Exclude<PauseAccess, "ok">;
  reason?: TrialRefusal;
  sessionId: string;
  onBack: () => void;
  onPass: () => void;
}) {
  const offer = usePassOffer();
  const trial = getTrial();
  const days = trial.kind === "days";
  const router = useRouter();
  useEffect(() => {
    if (need === "pass") track("trial_ended_gate");
  }, [need]);
  const signIn = () => {
    haptic("tap");
    markPageTransition("hold");
    // A new account clears what was on the device before it (someone else's
    // data), this Pause included: /start makes the Home card's Pause again.
    const cardId = getPauseRecord(sessionId)?.cardId;
    router.push(`/auth?mode=signup&redirectTo=${encodeURIComponent(cardId ? `/start?pause=${cardId}` : "/")}`);
  };
  return (
    <div className="grid flex-1 place-items-center text-center">
      <div className="grid max-w-[19rem] justify-items-center">
        <HarmonyFormVisual playing={false} dark className="ds-breathe w-[min(44vw,11rem)] opacity-80" />
        {need === "sign-in" ? (
          <>
            <h1 className="mt-8 text-xl font-semibold">Sign up for 2 free Pauses</h1>
            <p className="mt-2 text-sm leading-6" style={{ color: "var(--ds-on-navy-muted)" }}>
              {guestPauseUsed() ? GUEST_USED_OFFER : SIGNUP_OFFER} Everything you save stays in your account.
            </p>
            <NavyButton onClick={signIn} className="mt-8 px-8">
              Create account to begin
            </NavyButton>
          </>
        ) : (
          <>
            <h1 className="mt-8 text-xl font-semibold">Want to continue?</h1>
            <p className="mt-2 text-sm leading-6" style={{ color: "var(--ds-on-navy-muted)" }}>
              {days
                ? `Your ${TRIAL_DAYS} free days are over.`
                : reason === "device" || reason === "email"
                  ? "A free trial was already used on this device or email."
                  : FREE_USED}{" "}
              The Inner Pause Pass opens every Pause for a year{offer.priceInr < offer.listPriceInr ? `, now at ${Math.round((1 - offer.priceInr / offer.listPriceInr) * 100)}% off` : ""}.
            </p>
            <p className="mt-4 text-base">
              {offer.priceInr < offer.listPriceInr ? (
                <s className="mr-2" style={{ color: "var(--ds-on-navy-muted)" }}>
                  {rupees(offer.listPriceInr)}
                </s>
              ) : null}
              <span className="font-semibold">{rupees(offer.priceInr)}</span> a year
            </p>
            <p className="mt-1 text-[0.8rem] leading-5" style={{ color: "var(--ds-on-navy-muted)" }}>
              {PASS_PROMISE}
            </p>
            <NavyButton
              onClick={() => {
                haptic("tap");
                onPass();
              }}
              className="mt-6 px-8"
            >
              See the Pass
            </NavyButton>
          </>
        )}
        <button type="button" onClick={onBack} className="ds-tap mt-3 min-h-11 px-4 text-sm font-medium underline underline-offset-4" style={{ color: "var(--ds-on-navy-muted)" }}>
          Not now
        </button>
      </div>
    </div>
  );
}

const FEELING_WORDS: Record<Feeling, string> = { 1: "Worse", 2: "A little low", 3: "About the same", 4: "A little better", 5: "Much better" };

/** The check-in: how they feel now, 1 to 5 on a slider, then Done. */
function FeelingSlider({ onDone }: { onDone: (feeling: Feeling) => void }) {
  const [feeling, setFeeling] = useState<Feeling>(3);
  return (
    <div className="w-full">
      <label htmlFor="feeling" className="block text-base font-medium" style={{ color: "var(--ds-on-navy)" }}>
        How do you feel now?
      </label>
      <p className="mt-3 text-[1.6rem] font-semibold leading-none" aria-hidden="true">
        {feeling}
        <span className="text-base font-medium" style={{ color: "var(--ds-on-navy-muted)" }}>
          {" "}/ 5
        </span>
      </p>
      <p className="mt-1 text-sm font-medium" style={{ color: "#C4B5FD" }} aria-hidden="true">
        {FEELING_WORDS[feeling]}
      </p>
      <input
        id="feeling"
        type="range"
        min={1}
        max={5}
        step={1}
        value={feeling}
        aria-valuetext={`${feeling} of 5, ${FEELING_WORDS[feeling]}`}
        onChange={(event) => {
          haptic("tap");
          setFeeling(Number(event.target.value) as Feeling);
        }}
        className="feeling-slider mt-4 w-full"
      />
      <div className="mt-1 flex justify-between text-xs" style={{ color: "var(--ds-on-navy-muted)" }} aria-hidden="true">
        <span>1 · Worse</span>
        <span>5 · Much better</span>
      </div>
      <div className="mt-5">
        <button
          type="button"
          onClick={() => onDone(feeling)}
          className="ds-tap min-h-12 w-full rounded-full px-4 text-sm font-semibold"
          style={{ background: "#C4B5FD", color: "#1D1B4C" }}
        >
          Done
        </button>
      </div>
    </div>
  );
}

function PillButton({ children, onClick, label, pressed }: { children: ReactNode; onClick: () => void; label?: string; pressed?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
      className="ds-tap min-h-11 rounded-full px-4 text-[0.85rem] font-semibold"
      style={
        pressed
          ? { background: "#C4B5FD", color: "#1D1B4C", border: "1px solid #C4B5FD" }
          : { background: "rgba(248,250,252,0.1)", color: "var(--ds-on-navy)", border: "1px solid rgba(248,250,252,0.12)" }
      }
    >
      {children}
    </button>
  );
}

function CheckinButton({ label, onClick, wide = false }: { label: string; onClick: () => void; wide?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`ds-tap min-h-12 rounded-full px-4 text-sm font-semibold ${wide ? "w-full" : ""}`}
      style={{ background: "rgba(248,250,252,0.12)", color: "var(--ds-on-navy)", border: "1px solid rgba(248,250,252,0.14)" }}
    >
      {label}
    </button>
  );
}

// The end of the brand story ("You return to yourself", BRAND_IDENTITY.md
// Harmony Form board): after the session the rings settle into one quiet,
// glowing center. Peak-end: the last thing felt is calm, not a scoreboard.
const GUEST_SIGNUP = "/auth?mode=signup&from=guest&redirectTo=%2F";

// Signed out, after the guest Pause (1 Jan 2027): one reason to sign up, one
// button, and "Maybe later" back to Home. No wall: the Pause was already free.
function GuestSave({ onSignUp, onLater }: { onSignUp: () => void; onLater: () => void }) {
  return (
    <div className="ds-settle grid w-full max-w-[21rem] justify-items-center gap-5" data-testid="guest-save">
      <CompletionGlow />
      <div className="space-y-2">
        <h1 className="ds-h1" style={{ color: "var(--ds-on-navy)" }}>
          Save your Pause and get 2 more free.
        </h1>
        <p className="text-[0.95rem] leading-6" style={{ color: "var(--ds-on-navy-muted)" }}>
          Sign up to keep this Pause in your history and play any 2 more Pauses free. No card needed.
        </p>
      </div>
      <NavyButton
        onClick={() => {
          haptic("tap");
          onSignUp();
        }}
        className="w-full"
      >
        Sign up free
      </NavyButton>
      <button
        type="button"
        onClick={onLater}
        className="ds-tap inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium"
        style={{ color: "var(--ds-on-navy-muted)" }}
      >
        Maybe later
      </button>
    </div>
  );
}

function CompletionGlow() {
  return (
    <div className="relative grid h-28 w-28 place-items-center" aria-hidden="true">
      <span
        className="ds-breathe absolute inset-0 rounded-full"
        style={{ background: "radial-gradient(circle, rgba(196,181,253,0.55) 0%, rgba(124,106,237,0.22) 42%, transparent 70%)" }}
      />
      <span className="h-3 w-3 rounded-full" style={{ background: "var(--ds-on-navy)", boxShadow: "0 0 24px 6px rgba(196,181,253,0.6)" }} />
    </div>
  );
}

function PlayerFrame({ from, children }: { from: string | null; children: ReactNode }) {
  // The app template already fades every page in, so no entrance of its own.
  const frame = (
    <div
      className="page-navy flex min-h-dvh flex-col overflow-x-hidden px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
      style={{
        background: "radial-gradient(120% 70% at 50% 38%, #262357 0%, var(--ds-navy) 62%)",
        color: "var(--ds-on-navy)",
        fontFamily: "var(--ds-font-sans)",
        colorScheme: "dark",
      }}
    >
      {children}
    </div>
  );
  if (!from) return frame;
  return (
    <ViewTransition name={expandName(from)} share="expand" default="none">
      {frame}
    </ViewTransition>
  );
}
