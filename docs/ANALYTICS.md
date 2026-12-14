# Analytics: Meta Pixel and PostHog

Two tools count the funnel from an Instagram ad to a paid Pass. Both are
**off until their key is set**, and the keys are read when the app is
**built**, so set them in `/opt/innerpause/.env` and then deploy (or run
`npm run build`) again. Restarting alone isn't enough.

| Setting | What it is | Where to get it |
| --- | --- | --- |
| `NEXT_PUBLIC_META_PIXEL_ID` | Meta Pixel, so Instagram ads can learn who signs up and buys | Meta Events Manager → Data sources → your Pixel → the number under its name |
| `NEXT_PUBLIC_POSTHOG_KEY` | PostHog, to see where people drop off | PostHog → Project settings → Project API key (starts `phc_`) |
| `NEXT_PUBLIC_POSTHOG_HOST` | Optional. Default `https://us.i.posthog.com` | Use `https://eu.i.posthog.com` for an EU project |

The code is `frontend/lib/analytics.ts`; it loads from
`frontend/components/analytics-agent.tsx` in the app layout.

## What is sent

Nothing personal: no email, no name, no phone, nothing anyone writes or
says. PostHog gets the account id after sign in, so one person's visits
join up. Page views are sent on every route change. PostHog autocapture
and session recording are off.

## The events, in funnel order

| Event | When | Meta standard event |
| --- | --- | --- |
| `landing_cta` | Tapped the main button on /welcome or /install (`from`) | (custom) |
| `sign_up` | Created an account (`with_phone`: true or false) | CompleteRegistration |
| `trial_started` | Confirmed "Start your 3 free days?" | StartTrial |
| `pause_started` | Any Pause began playing (`kind`, `centres`, `card`) | (custom) |
| `pause_completed` | A Pause reached the check in | (custom) |
| `trial_ended_gate` | Saw "Your 3 free days are over" | (custom) |
| `pass_viewed` | Opened the Pass page | ViewContent |
| `checkout_opened` | Opened Razorpay (`value` in ₹) | InitiateCheckout |
| `purchase` | Paid for the Pass (`value` in ₹) | Purchase |

## Checking it works

1. Meta: install the "Meta Pixel Helper" Chrome extension, open the live
   site and sign up with a test account. The helper shows PageView and
   CompleteRegistration. Events Manager → Test events shows them too.
2. PostHog: Activity → Live events shows `$pageview` and the events above
   within a few seconds.

The Privacy Policy (`/privacy-policy`) already says both are used.
