'use client';

import { track } from "@/lib/analytics";
import type { RoutineId } from "@/lib/routine-ids";
import { apiFetch } from "@/lib/api";
import { inAppBrowser, installPlatform, iosVersion, isStandalone } from "@/lib/install-prompt";
import type { CalmDays, NotificationKind } from "@/lib/notification-preferences";
import { activeProgramme, readProgrammeState, writeProgrammeState } from "@/lib/programme-storage";

// Daily Practice reminders by web push (Kinverse's feature, on our backend:
// backend/src/routes/practice.ts sends them at your time, in your time
// zone). One reminder per device. Signed out, the choice waits on the
// device and connects after sign-in (connectPendingReminder).

export interface ReminderSetupResult {
  permission: NotificationPermission | 'unsupported';
  pushReady: boolean;
  /** Saved on the device; connects at the next sign-in. */
  waitingForSignIn?: boolean;
  message: string;
}

const PENDING_KEY = 'inner-pause:pending-reminder';
/** Whether reminders may show the path and task on the lock screen ("1"). Off by default. */
const DETAILS_KEY = 'inner-pause:reminder-details';
const SUBSCRIBE_TIMEOUT_MS = 10_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => { window.clearTimeout(timer); resolve(value); },
      (error: unknown) => { window.clearTimeout(timer); reject(error); },
    );
  });
}

interface ReminderRequest {
  pathId: string;
  reminderTime: string;
  /** The task your last day gave you: the reminder asks about it. */
  task?: string;
}

function urlBase64ToUint8Array(value: string) {
  const padding = '='.repeat((4 - value.length % 4) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  return Uint8Array.from([...raw].map(character => character.charCodeAt(0)));
}

export function notificationSupport() {
  return typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
}

/**
 * Whether this device can get notifications, and if not, why:
 * - "ok": yes
 * - "ios-needs-install": iPhone/iPad only show them for an app on the Home Screen
 * - "ios-too-old": iOS before 16.4 has no web notifications at all
 * - "in-app": Instagram's or Facebook's own browser
 * - "unsupported": any other browser without Web Push
 */
export type PushSupport = 'ok' | 'ios-needs-install' | 'ios-too-old' | 'in-app' | 'unsupported';

export function pushSupport(): PushSupport {
  if (typeof window === 'undefined') return 'unsupported';
  if (inAppBrowser()) return 'in-app';
  if (installPlatform() === 'ios') {
    const version = iosVersion();
    if (version !== null && version < 16.4) return 'ios-too-old';
    if (!isStandalone()) return 'ios-needs-install';
  }
  return notificationSupport() ? 'ok' : 'unsupported';
}

export function reminderDetailsShown() {
  return typeof window !== 'undefined' && window.localStorage.getItem(DETAILS_KEY) === '1';
}

/** Asks the browser, and records the answer (granted / denied / default). Only ever after a tap. */
async function askPermission() {
  const before = Notification.permission;
  const permission = await Notification.requestPermission();
  if (permission !== before) track('notification_permission', { state: permission });
  return permission;
}

function sameKey(subscription: PushSubscription, publicKey: string) {
  const current = subscription.options?.applicationServerKey;
  if (!current) return true; // Can't tell (older browsers): assume it's ours.
  const expected = urlBase64ToUint8Array(publicKey);
  const actual = new Uint8Array(current);
  return actual.length === expected.length && actual.every((byte, index) => byte === expected[index]);
}

/**
 * This device's push subscription, made if needed. One made with an old
 * server key (the keys were changed) can't receive anything, so it is
 * replaced.
 */
async function deviceSubscription(publicKey: string) {
  const registration = await pushRegistration();
  const existing = await registration.pushManager.getSubscription();
  if (existing && sameKey(existing, publicKey)) return existing;
  if (existing) await existing.unsubscribe().catch(() => false);
  return registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(publicKey),
  });
}

/**
 * The first subscription a browser ever makes can take half a minute
 * (Chrome registering with its push service). Whoever waits stops waiting
 * after `ms`, but the subscription carries on, and `late` gets it when it
 * lands, so the reminder still connects.
 */
async function deviceSubscriptionWithin(publicKey: string, ms: number, late?: (subscription: PushSubscription) => void) {
  const pending = deviceSubscription(publicKey);
  try {
    return await withTimeout(pending, ms);
  } catch (error) {
    if (late && error instanceof Error && error.message === 'timeout') pending.then(late, () => undefined);
    throw error;
  }
}

/** How long "Send a test notification" waits for a first subscription. */
const TEST_SUBSCRIBE_TIMEOUT_MS = 45_000;

async function currentSubscription() {
  if (!notificationSupport()) return null;
  try {
    const registration = await navigator.serviceWorker.getRegistration('/sw.js');
    return (await registration?.pushManager.getSubscription()) ?? null;
  } catch {
    return null;
  }
}

async function pushPublicKey(): Promise<string | null> {
  try {
    const response = await apiFetch('/api/practice/push-config');
    if (!response.ok) return null;
    const payload = (await response.json()) as { publicKey?: string | null };
    return payload.publicKey ?? null;
  } catch {
    return null;
  }
}

async function pushRegistration() {
  const registration = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  return registration;
}

/** Sends this device's subscription to the server. "signed-out" when there's no session. */
async function sendSubscription(subscription: PushSubscription, request: ReminderRequest): Promise<'ok' | 'signed-out'> {
  const response = await apiFetch('/api/practice/push-subscriptions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subscription: subscription.toJSON(),
      pathId: request.pathId,
      reminderTime: request.reminderTime,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      ...(request.task ? { task: request.task } : {}),
      details: reminderDetailsShown(),
    }),
  });
  if (response.status === 401) return 'signed-out';
  if (!response.ok) throw new Error('The reminder could not be connected. Your path is still saved.');
  return 'ok';
}

export async function enableProgrammeReminder(request: ReminderRequest): Promise<ReminderSetupResult> {
  if (!notificationSupport()) return { permission: 'unsupported', pushReady: false, message: 'This browser can’t show reminders. Your path is saved.' };

  const permission = Notification.permission === 'granted' ? 'granted' : await askPermission();
  if (permission !== 'granted') return { permission, pushReady: false, message: 'Notifications are off. You can turn them on later in your browser settings.' };

  const publicKey = await pushPublicKey();
  if (!publicKey) return { permission, pushReady: false, message: 'Your reminder time is saved. Reminders aren’t switched on for Inner Pause yet.' };

  // A push service can stall or refuse; starting the path never waits on it.
  let subscription: PushSubscription;
  try {
    subscription = await deviceSubscriptionWithin(publicKey, SUBSCRIBE_TIMEOUT_MS, (late) => {
      void sendSubscription(late, request).then((result) => {
        if (result === 'signed-out') window.localStorage.setItem(PENDING_KEY, JSON.stringify(request));
      }, () => undefined);
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'timeout') {
      return { permission, pushReady: false, message: 'Your path is saved. The reminder is still being set up. The first time can take a minute.' };
    }
    return { permission, pushReady: false, message: 'This browser couldn’t set up reminders. Your path is saved.' };
  }

  if ((await sendSubscription(subscription, request)) === 'signed-out') {
    window.localStorage.setItem(PENDING_KEY, JSON.stringify(request));
    return { permission, pushReady: false, waitingForSignIn: true, message: 'Your reminder is saved. Sign in to get it when the app is closed.' };
  }
  window.localStorage.removeItem(PENDING_KEY);
  return { permission, pushReady: true, message: `Your daily reminder is on for ${request.reminderTime}.` };
}

/** After sign-in: connects a reminder chosen while signed out. Quiet if there's nothing to do. */
export async function connectPendingReminder() {
  if (!notificationSupport() || Notification.permission !== 'granted') return;
  const raw = window.localStorage.getItem(PENDING_KEY);
  if (!raw) return;
  try {
    const request = JSON.parse(raw) as ReminderRequest;
    const registration = await navigator.serviceWorker.getRegistration('/sw.js');
    const subscription = await registration?.pushManager.getSubscription();
    if (subscription && (await sendSubscription(subscription, request)) === 'ok') window.localStorage.removeItem(PENDING_KEY);
  } catch {
    // Tried again at the next sign-in.
  }
}

/**
 * A day done: the reminder now asks about the task it gave. Only updates a
 * reminder this device already has; never asks for permission.
 */
export async function updateReminderTask(request: ReminderRequest) {
  if (!notificationSupport() || Notification.permission !== 'granted') return;
  try {
    const registration = await navigator.serviceWorker.getRegistration('/sw.js');
    const subscription = await registration?.pushManager.getSubscription();
    if (subscription) await sendSubscription(subscription, request);
  } catch {
    // The reminder still comes, with its usual words.
  }
}

/** Stops this device's Practice reminder (a finished path). Its other notifications carry on. */
export async function disableProgrammeReminder() {
  window.localStorage.removeItem(PENDING_KEY);
  if (!notificationSupport()) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration('/sw.js');
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return;
    await apiFetch('/api/practice/push-subscriptions', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    }).catch(() => undefined);
  } catch {
    // Nothing more to stop.
  }
}

/**
 * You → Notifications → Practice reminder: the server stops or resumes that
 * kind; on also reconnects the path you're on, if it had a reminder.
 */
export async function followPracticeNotificationsSetting(enabled: boolean) {
  const result = await changeNotificationSettings({ kinds: { practice: enabled } });
  if (!enabled) return result;
  const current = activeProgramme(readProgrammeState());
  if (current && current.status === 'active' && notificationSupport() && Notification.permission === 'granted') {
    await enableProgrammeReminder({ pathId: current.issueId, reminderTime: current.reminderTime }).catch(() => undefined);
  }
  return result;
}

/** What You → Notifications shows about this device, all of it checked live. */
export interface PushStatus {
  support: PushSupport;
  /** The browser's own answer: allowed, blocked, or not asked yet. */
  permission: NotificationPermission | 'unsupported';
  /** Whether Inner Pause's server can send at all (VAPID keys set). Null when it couldn't be reached. */
  configured: boolean | null;
  signedIn: boolean;
  /** The browser holds a push subscription for Inner Pause. */
  subscribed: boolean;
  /** This device's settings as the server has them (null: not connected yet). */
  device: DeviceSettings | null;
  /** This device's Practice reminder as the server has it. */
  reminder: {
    active: boolean;
    pathId: string;
    pathName: string | null;
    reminderTime: string;
    timezone: string;
    details: boolean;
  } | null;
}

export interface PlannedMomentReminder {
  id: string;
  at: string;
  label: string | null;
}

export interface DeviceSettings {
  active: boolean;
  /** The main switch. */
  enabled: boolean;
  kinds: Record<NotificationKind, boolean>;
  gentleTime: string;
  eveningTime: string;
  /** Daily calm: every day or 3 a week. */
  calmDays: CalmDays;
  /** Daily routines on this device, each with its time. */
  routines?: Partial<Record<RoutineId, string>>;
  details: boolean;
  plannedMoments: PlannedMomentReminder[];
}

const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export async function readPushStatus(): Promise<PushStatus> {
  const support = pushSupport();
  const permission = notificationSupport() ? Notification.permission : 'unsupported';
  const subscription = permission === 'granted' ? await currentSubscription() : null;
  try {
    const response = await apiFetch('/api/practice/push-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: subscription?.endpoint, timezone: deviceTimeZone() }),
    });
    if (!response.ok) throw new Error('status');
    const payload = (await response.json()) as { configured: boolean; signedIn: boolean; device?: DeviceSettings | null; reminder: PushStatus['reminder'] };
    return { support, permission, configured: payload.configured, signedIn: payload.signedIn, subscribed: Boolean(subscription), device: payload.device ?? null, reminder: payload.reminder };
  } catch {
    return { support, permission, configured: null, signedIn: false, subscribed: Boolean(subscription), device: null, reminder: null };
  }
}

/**
 * When the app opens: keeps this device's reminder right. The server gets
 * the device's time zone (a reminder follows you when you travel), and a
 * reminder the server lost (the browser renewed its subscription, the keys
 * changed, the push service retired it) is connected again. Never asks for
 * permission.
 */
export async function syncPushSubscription() {
  if (pushSupport() !== 'ok' || Notification.permission !== 'granted') return;
  const current = activeProgramme(readProgrammeState());
  const wantsReminder = Boolean(current && current.status === 'active' && current.reminderEnabled);
  try {
    const status = await readPushStatus();
    if (!status.signedIn || !status.configured || !wantsReminder || !current) return;
    if (status.subscribed && status.reminder?.active) return;
    await enableProgrammeReminder({ pathId: current.issueId, reminderTime: current.reminderTime });
  } catch {
    // Tried again next time the app opens.
  }
}

export type TestResult = { ok: true; message: string } | { ok: false; message: string };

/** You → Notifications → "Send a test notification". Asks for permission if needed (this is a tap). */
export async function sendTestNotification(): Promise<TestResult> {
  const support = pushSupport();
  if (support !== 'ok') return { ok: false, message: 'This browser can’t show notifications.' };
  const permission = Notification.permission === 'granted' ? 'granted' : await askPermission();
  if (permission === 'denied') return { ok: false, message: 'Notifications are blocked for Inner Pause. Allow them in your browser or phone settings, then try again.' };
  if (permission !== 'granted') return { ok: false, message: 'Notifications weren’t allowed, so nothing was sent.' };
  const publicKey = await pushPublicKey();
  if (!publicKey) return { ok: false, message: 'Notifications aren’t switched on for Inner Pause yet.' };
  let subscription: PushSubscription;
  try {
    subscription = await deviceSubscriptionWithin(publicKey, TEST_SUBSCRIBE_TIMEOUT_MS);
  } catch {
    return { ok: false, message: 'Notifications did not turn on. Please try again in a minute.' };
  }
  try {
    const response = await apiFetch('/api/practice/push-test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: subscription.toJSON() }),
    });
    if (response.ok) return { ok: true, message: 'Sent. It should arrive in a few seconds. If it doesn’t, check that your phone isn’t on Do Not Disturb or Focus.' };
    const payload = (await response.json().catch(() => ({}))) as { error?: string; reason?: string };
    if (payload.reason === 'expired') {
      // The browser's link is dead: drop it so the next try makes a fresh one.
      await subscription.unsubscribe().catch(() => false);
    }
    return { ok: false, message: payload.error ?? 'The test couldn’t be sent. Try again shortly.' };
  } catch {
    return { ok: false, message: 'You seem to be offline. Try again when you’re connected.' };
  }
}

/**
 * Changes the reminder time or lock-screen details for the path you're on.
 * The time is saved with the path on this device too, so it shows
 * everywhere and survives reconnecting.
 */
export async function changeReminder(changes: { reminderTime?: string; details?: boolean }): Promise<{ ok: boolean; message: string }> {
  if (changes.details !== undefined) window.localStorage.setItem(DETAILS_KEY, changes.details ? '1' : '0');
  if (changes.reminderTime) {
    const state = readProgrammeState();
    const current = activeProgramme(state);
    if (current) {
      writeProgrammeState({
        ...state,
        enrollments: state.enrollments.map((item) => (item.id === current.id ? { ...item, reminderTime: changes.reminderTime! } : item)),
      });
    }
  }
  const subscription = await currentSubscription();
  if (!subscription) return { ok: true, message: 'Saved on this device.' };
  try {
    const response = await apiFetch('/api/practice/push-subscriptions', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: subscription.endpoint, timezone: deviceTimeZone(), ...changes }),
    });
    if (response.status === 404) {
      // The server has no reminder for this device: connect it afresh.
      const current = activeProgramme(readProgrammeState());
      if (current && current.status === 'active') {
        const result = await enableProgrammeReminder({ pathId: current.issueId, reminderTime: current.reminderTime });
        return { ok: result.pushReady, message: result.message };
      }
      return { ok: true, message: 'Saved on this device.' };
    }
    if (!response.ok) throw new Error('save');
    return { ok: true, message: changes.reminderTime ? `Your reminder is now at ${changes.reminderTime}.` : 'Saved.' };
  } catch {
    return { ok: false, message: 'That didn’t save. Check your connection and try again.' };
  }
}

export type SettingsResult = { ok: boolean; message: string };

/**
 * You → Notifications → the main switch, on. Asks for permission (this is a
 * tap), subscribes this browser and tells the server, with the default
 * kinds. Each step that can fail says what to do in words.
 */
export async function enableNotifications(): Promise<SettingsResult> {
  const support = pushSupport();
  if (support === 'ios-needs-install') return { ok: false, message: 'On iPhone, add Inner Pause to your Home Screen first, then open it from there and turn this on.' };
  if (support === 'ios-too-old') return { ok: false, message: 'Notifications need iOS 16.4 or later.' };
  if (support === 'in-app') return { ok: false, message: 'Open Inner Pause in Safari or Chrome to turn on notifications.' };
  if (support !== 'ok') return { ok: false, message: 'This browser can’t show notifications.' };
  const permission = Notification.permission === 'granted' ? 'granted' : await askPermission();
  if (permission === 'denied') return { ok: false, message: 'Notifications are blocked for Inner Pause. Allow them in your phone or browser settings, then try again.' };
  if (permission !== 'granted') return { ok: false, message: 'Notifications weren’t allowed, so nothing changed.' };
  const publicKey = await pushPublicKey();
  if (!publicKey) return { ok: false, message: 'Inner Pause can’t send notifications just yet. We’re switching them on; please try again soon.' };
  let subscription: PushSubscription;
  try {
    subscription = await deviceSubscriptionWithin(publicKey, TEST_SUBSCRIBE_TIMEOUT_MS);
  } catch {
    return { ok: false, message: 'Notifications did not turn on. Please try again in a minute.' };
  }
  try {
    const response = await apiFetch('/api/practice/notifications/device', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: subscription.toJSON(), timezone: deviceTimeZone(), details: reminderDetailsShown() }),
    });
    if (response.status === 401) return { ok: false, message: 'Sign in to get notifications.' };
    if (!response.ok) throw new Error('device');
    track('notifications_enabled');
    // A Practice path already running gets its reminder on this device too.
    const current = activeProgramme(readProgrammeState());
    if (current && current.status === 'active' && current.reminderEnabled) {
      await enableProgrammeReminder({ pathId: current.issueId, reminderTime: current.reminderTime }).catch(() => undefined);
    }
    return { ok: true, message: 'Notifications are on for this device.' };
  } catch {
    return { ok: false, message: 'That didn’t save. Check your connection and try again.' };
  }
}

/** Changes this device's settings on the server: main switch, kinds, times, details. */
export async function changeNotificationSettings(changes: {
  enabled?: boolean;
  kinds?: Partial<Record<NotificationKind, boolean>>;
  gentleTime?: string;
  eveningTime?: string;
  calmDays?: CalmDays;
  /** A routine's time, or null to switch it off. */
  routines?: Partial<Record<RoutineId, string | null>>;
}): Promise<SettingsResult> {
  const subscription = await currentSubscription();
  if (!subscription) return { ok: false, message: 'Turn on notifications on this device first.' };
  try {
    const response = await apiFetch('/api/practice/push-subscriptions', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: subscription.endpoint, timezone: deviceTimeZone(), ...changes }),
    });
    if (response.status === 404) return { ok: false, message: 'Turn on notifications on this device first.' };
    if (response.status === 400) {
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      return { ok: false, message: payload.error ?? 'That didn’t save. Please try again.' };
    }
    if (!response.ok) throw new Error('save');
    return { ok: true, message: 'Saved.' };
  } catch {
    return { ok: false, message: 'That didn’t save. Check your connection and try again.' };
  }
}

/** Moments → Coming up: a reminder 15 minutes before a planned Moment. */
export async function planMomentReminder(at: Date, label: string): Promise<{ ok: true; moment: PlannedMomentReminder } | { ok: false; message: string }> {
  const subscription = await currentSubscription();
  if (!subscription) return { ok: false, message: 'Turn on notifications in Settings → Notifications to get a reminder.' };
  try {
    const response = await apiFetch('/api/practice/notifications/moments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: subscription.endpoint, at: at.toISOString(), label }),
    });
    const payload = (await response.json().catch(() => ({}))) as { moment?: PlannedMomentReminder; error?: string };
    if (response.status === 404) return { ok: false, message: 'Turn on notifications in Settings → Notifications to get a reminder.' };
    if (!response.ok || !payload.moment) return { ok: false, message: payload.error ?? 'That didn’t save. Try again.' };
    return { ok: true, moment: payload.moment };
  } catch {
    return { ok: false, message: 'You seem to be offline. Try again when you’re connected.' };
  }
}

export async function removeMomentReminder(id: string) {
  const subscription = await currentSubscription();
  if (!subscription) return;
  await apiFetch('/api/practice/notifications/moments', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint: subscription.endpoint, id }),
  }).catch(() => undefined);
}
