# Analytics and advertising

Inner Pause measures the path from an Instagram ad to a paid Pass in three
layers. Updated 14 December 2026 (branch `feature/instagram-ready`).

| Layer | What it is | Switched on by |
| --- | --- | --- |
| First-party events | Counts kept in our own database (`events` collection). Always on. | Nothing to set |
| Meta Pixel + Conversions API | Tells Meta about sign ups and purchases so Instagram ads can learn. | Admin → Advertising (no deploy needed) |
| PostHog (optional) | Product analytics, if wanted besides the admin dashboard. | `NEXT_PUBLIC_POSTHOG_KEY` at build time |

Meta and PostHog load **only after the visitor says yes** in the cookie
banner while "Ask before measuring ads" is on (the default). People can
change their answer in You → Data & Privacy.

## 1. First-party events

- Code: `frontend/lib/analytics.ts` (the app), `backend/src/routes/events.ts`
  (`POST /api/events`, 60 a minute per IP), `backend/src/events-store.ts`.
- The allowed event names and properties are one list in
  `shared/src/analytics.ts`; anything else is dropped by the server.
- Each event keeps: name, time, a random browser id (`anonId`), the account
  id once signed in, utm tags and whether the visit came from an ad, the
  kind of device and browser, whether the app ran installed, and a few short
  labels (`from`, `method`, `kind`, `state`, …).
- **Never** stored: names, emails, phone numbers, feelings, anything written
  or said, Pause content.
- Events are deleted automatically after 395 days (TTL index).
- The server records the events it sees happen itself: `sign_up`, `login`,
  `checkout_opened`, `purchase` (`kind`: new / renewal),
  `free_pause_started`, `free_pause_completed`, `notification_sent`,
  `notification_failed`.

### Events, in funnel order

| Event | When |
| --- | --- |
| `landing_view` | A public page (/welcome, /install, /start) opened |
| `landing_engaged` | Scrolled half the landing page or used its feeling picker |
| `landing_cta`, `explore_clicked` | Tapped a start button (`from`: floating, feelings, pricing, final) or "See how it helps" |
| `sign_up_started` | The sign up form opened |
| `sign_up`, `login` | Account created / signed in (`method`) |
| `free_pause_started`, `free_pause_completed` | The one free Pause began / reached its end |
| `first_pause_done_viewed` | The screen after the free Pause |
| `pause_started`, `pause_completed` | Any Pause |
| `app_open` | The app opened (`standalone`: installed or not) |
| `install_prompt_shown`, `install_clicked`, `install_completed` | Install guide shown, button tapped, browser confirmed install (Chrome/Edge only) |
| `trial_ended_gate`, `pass_viewed`, `pass_offer_clicked` | Reached the Pass gate / page / offer |
| `checkout_opened`, `checkout_failed`, `checkout_cancelled`, `purchase` | Paying |
| `notification_permission` | Answer to the browser's question (`state`) |
| `notification_opened` | A notification was tapped (`kind`) |
| `notification_sent`, `notification_failed` | Server: a reminder went out / couldn't |

## 2. Meta Pixel and Conversions API

Set everything in **Admin → Advertising** (stored in the `settings`
collection; tokens encrypted with a key made from `AUTH_SECRET` and never
shown again):

1. Pixel id (Events Manager → Data sources).
2. Conversions API access token (Events Manager → Settings → Conversions API
   → Generate access token).
3. Test Event Code while testing (Events Manager → Test events). Press
   **Check connection**, then **Send a test event**: it appears under Test
   events only. Empty the code before ads run.
4. Tick only the events Meta allows for the data source category it gives
   Inner Pause. Read Meta's Business Tools terms and its health and wellness
   rules first; untick anything restricted. Do not rename events to get
   around a restriction.
5. Switch on "Send events to Meta" and Save.

What Meta can get (each can be switched off):

| Meta event | Our event | Sent from |
| --- | --- | --- |
| PageView | `landing_view` (public pages only) | Browser |
| CompleteRegistration | `sign_up` | Browser and server, same `event_id` (`signup-<userId>`) so Meta counts once |
| ViewContent | `pass_viewed` | Browser |
| InitiateCheckout | `checkout_opened` | Browser and server (`checkout-<orderId>`) |
| Purchase | `purchase` (amount in INR) | Browser and server (`purchase-<orderId>`) |

Never sent to Meta: anything about Pauses, feelings, Moments, Practice,
reminders, or any address inside the app. The Pixel loads only on
`/welcome`, `/install`, `/start`, `/auth` and `/profile/pass`, with Meta's
automatic event collection off. The server sends a hashed account id, the
browser's IP and user agent, Meta's `fbp`/`fbc` cookies, and the hashed
email only if "Send hashed email" is on. Nothing goes to Meta for a person
who said no (or wasn't asked) while consent is required.

The last 14 days of server sends are listed at the bottom of the
Advertising page (`meta_event_log` collection).

`NEXT_PUBLIC_META_PIXEL_ID` in the server's `.env` only pre-fills the Pixel
id; Meta stays off until it is switched on in Admin → Advertising.

## 3. Ad spend in Admin → Analytics

Give the ad account id (`act_…`) and a token with `ads_read` (a system user
token is best; otherwise the Conversions API token is tried). The dashboard
then reads spend and clicks per ad per day from the Marketing API, and works
out cost per visitor, cost per registration, cost per free Pause, CAC and
ROAS. Without it those show **Unavailable**. Spend in a currency other than
rupees is not mixed with rupee revenue.

Campaign and ad rows are joined by name: name the ad links'
`utm_campaign` after the Meta campaign and `utm_content` after the ad, for
example `?utm_source=instagram&utm_medium=paid_social&utm_campaign={{campaign.name}}&utm_content={{ad.name}}`
(Meta fills the `{{…}}` values itself).

## 4. The admin dashboard

`/admin` → Analytics (`backend/src/analytics-report.ts`): A overview,
B acquisition, C funnel, D PWA, E engagement and retention, F revenue,
G notifications. Filters: dates (India time), campaign, device, new or
existing users; Download CSV gives every number and table.

Rules it follows: admin accounts are left out; nothing is made up; a number
that can't be known (spend without access, refunds, retention before day N
arrives, renewals before any Pass is a year old, delivery receipts web push
doesn't give) is **Unavailable** with the reason, never 0. Installs are split
into confirmed (browser said so), inferred (opened as the installed app) and
unknown.

## 5. PostHog (optional)

Set `NEXT_PUBLIC_POSTHOG_KEY` (and `NEXT_PUBLIC_POSTHOG_HOST` for an EU
project) in `/opt/innerpause/.env` and deploy again (it is read at build
time). Autocapture and session recording stay off; it gets the same events
and the account id after sign in, only with consent.

## Checking it works

1. First-party: open /welcome with `?utm_source=instagram&utm_campaign=test`,
   sign up, and look at Admin → Analytics for today.
2. Meta: with a Test Event Code saved, **Send a test event**, then sign up
   with a test account; Events Manager → Test events shows PageView and
   CompleteRegistration from both browser and server, merged into one.
3. PostHog: Activity → Live events.
