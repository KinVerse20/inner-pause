# Ad funnel counts (server side)

Added 1 Jan 2027. These counts are kept on our own server, so ad blockers, Safari Private and in-app browsers don't hide them. The Meta Pixel events carry on unchanged alongside them.

## What is stored

There is one record per step per browser session, in the MongoDB collection `funnel`. A unique index on `sid` + `step` means refreshes and replays add nothing. Each record holds only these fields:

| Field | Value |
|---|---|
| `step` | One of the 12 steps below |
| `at` | When the step first happened |
| `variant` | `v_a1`, `v_b1` or `v_generic`, from the landing page's `utm_content` (the first ad version seen wins) |
| `sid` | A random id the browser keeps only for this (`inner-pause:funnel-id`). It is not the analytics id, so it never joins an account. |

The record never holds a feeling, health detail, journal text, email, phone, name or account id. The server records registration, checkout and purchase itself, using the `sid` the app sends along. No account id is written to the record.

## The 12 steps

| # | Step | Counted when | By |
|---|---|---|---|
| 1 | `landing_view` | The welcome page opens | app |
| 2 | `calm_start` | The guest Pause's sound is really playing (the same check as Meta's Lead). A file that never loads isn't counted and doesn't use up the guest Pause. | app |
| 3–5 | `progress_25/50/75` | The guest Pause reaches 25, 50 and 75% | app |
| 6 | `completion` | The guest Pause plays to its end (Pauses ended early aren't counted) | app |
| 7 | `signup_view` | The sign up form opens | app |
| 8 | `registration` | An account is created | server |
| 9 | `price_view` | The Pass screen (the price and the Pay button) opens | app |
| 10 | `checkout_open` | A Razorpay order is made and checkout opens | server |
| 11 | `payment_failed` | Razorpay reports a failed payment | app |
| 12 | `purchase` | The server has checked the payment's signature (`/api/pass/verify`) | server |

"By app" means the browser sends the step to `POST /api/funnel`. Steps 8, 10 and 12 are refused on that route.

Limitation: a payment that only arrives through Razorpay's webhook (for example, the app was closed mid-payment) still grants the Pass and is counted in the events store. It is not a funnel `purchase`, because the webhook has no session id.

## Reading the counts

**On the server (live):**

```sh
cd /opt/innerpause/current/backend
sudo -u innerpause bash -c 'set -a; . /opt/innerpause/.env; set +a; npx tsx scripts/funnel-report.ts --since 2026-12-28'
```

Add `--json` for JSON. `--since` defaults to 2026-12-28, the day the ads went live, at midnight IST.

**In a browser, signed in as an admin:**

`/api/admin/funnel?since=2026-12-28&format=text` (omit `format` to get JSON).

The output has two tables. Each shows the step, the total, the A1 / B1 / generic split and the conversion from the previous step:

1. **Funnel:** the funnel store, exact, from the day this shipped.
2. **Estimate from the older events:** the same steps rebuilt from the events collection, for 28 Dec until the funnel store went live. It counts sessions per event name. Three steps are close but not the same:
   - `calm_start` is "played 10 seconds".
   - `completion` includes Pauses ended early.
   - `payment_failed` only counts a failed checkout that was then closed.
