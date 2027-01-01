import { FREE_PAUSE_KINDS, FREE_PAUSES, PASS_DURATION_DAYS, TRIAL_DAYS, type FreePauseKind } from "@inner-pause/shared";
import { Hono } from "hono";
import { ObjectId } from "mongodb";

import { getVerifiedSession } from "../auth/session";
import { invalidBody, readJsonObject, stringField } from "../http";
import { deviceIdField } from "../free-pause-guard";
import { clientIp } from "../client-ip";
import { cleanContext, recordServerEvent } from "../events-store";
import { funnelSessionOf, recordFunnelStep } from "../funnel-store";
import { sendMetaEvent } from "../meta";
import { passPrice } from "../pass-price";
import {
  emailRequestReceived,
  MAX_REFUND_DETAILS,
  publicRefund,
  REFUND_DAYS,
  REFUND_REASON_LABEL,
  REFUND_REASONS,
  refundsCollection,
  withinRefundWindow,
  type RefundReason,
} from "../refund-store";
import {
  completeFreePause,
  completePassOrder,
  startTrial,
  createPassOrder,
  isValidPaymentSignature,
  isValidWebhookSignature,
  latestPaidOrder,
  passStateOf,
  razorpayConfigured,
  razorpayKeyId,
} from "../pass-store";

export const passRoutes = new Hono();

// The offer, whether it can be bought right now, and (signed in) your Pass.
passRoutes.get("/", async (c) => {
  const verified = await getVerifiedSession(c);
  const { priceInr, listPriceInr } = await passPrice();
  return c.json({
    priceInr,
    listPriceInr,
    durationDays: PASS_DURATION_DAYS,
    trialDays: TRIAL_DAYS,
    freePauses: FREE_PAUSES,
    available: razorpayConfigured(),
    pass: verified ? passStateOf(verified.record) : null,
  });
});

passRoutes.post("/order", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ error: "Sign in to get the Pass, so it stays with your account." }, 401);
  if (!razorpayConfigured()) return c.json({ error: "Payments aren't set up yet. Please try again later." }, 503);
  // An earlier lifetime Pass never needs renewing: never take a payment for it.
  if (passStateOf(verified.record).lifetime) return c.json({ error: "You already have the Pass for life." }, 409);
  try {
    const order = await createPassOrder(verified.record._id.toString());
    // Checkout opened: counted, and (if allowed) InitiateCheckout to Meta
    // with the id the browser's Pixel uses too (checkout-<order>).
    const body = (await readJsonObject(c)) ?? {};
    const record = verified.record;
    await recordServerEvent("checkout_opened", { ...cleanContext(body.context), userId: record._id }, { value: order.amount / 100 });
    await recordFunnelStep("checkout_open", funnelSessionOf(body.funnel));
    await sendMetaEvent({
      event: "InitiateCheckout",
      eventId: `checkout-${order.orderId}`,
      user: { id: record._id.toString(), email: record.email, marketingConsent: record.marketingConsent, signupSource: record.signupSource },
      request: { ip: clientIp(c), userAgent: c.req.header("user-agent"), fbp: typeof body.fbp === "string" ? body.fbp.slice(0, 100) : undefined },
      money: { value: order.amount / 100, currency: "INR" },
      sourceUrl: `${(process.env.APP_URL ?? "https://theinnerpause.com").replace(/\/$/, "")}/profile/pass`,
    });
    return c.json({
      ...order,
      keyId: razorpayKeyId(),
      prefill: { name: verified.record.fullName, email: verified.record.email, contact: verified.record.phone },
    });
  } catch (error) {
    console.error("[pass] order failed:", error instanceof Error ? error.message : error);
    return c.json({ error: "Couldn't start the payment. Please try again." }, 502);
  }
});

const kindField = (value: unknown): FreePauseKind | null => (FREE_PAUSE_KINDS as readonly unknown[]).includes(value) ? (value as FreePauseKind) : null;

// Before a Pause plays without the Pass, the app asks here. Newer accounts:
// any two free Pauses (the Pause's id, and the
// device's random id, to keep it to one trial per person). Older accounts: the first Pause starts their 3 free
// days, and later ones within the days are simply allowed. 402 when the
// trial is used; `reason` says why.
passRoutes.post("/trial", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ error: "Sign in to start your trial." }, 401);
  const body = (await readJsonObject(c)) ?? {};
  const pauseId = stringField(body.pauseId, 100) ?? "";
  const result = await startTrial(verified.record._id, pauseId, deviceIdField(body.deviceId), new Date(), kindField(body.kind));
  if (!result) return c.json({ error: "Authentication required." }, 401);
  return c.json(result, result.allowed ? 200 : 402);
});

// A free Pause has played 10 seconds: its kind is used from now on.
passRoutes.post("/trial/count", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ error: "Authentication required." }, 401);
  const body = (await readJsonObject(c)) ?? {};
  // The slot is the one this Pause holds (any two Pauses since 23 Dec), whatever `kind` an older app sends.
  const pass = await completeFreePause(verified.record._id, stringField(body.pauseId, 100) ?? "");
  if (!pass) return c.json({ error: "Authentication required." }, 401);
  return c.json({ pass });
});

// Older app versions: the free Pause reached its check in.
passRoutes.post("/trial/complete", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ error: "Authentication required." }, 401);
  const body = (await readJsonObject(c)) ?? {};
  const pass = await completeFreePause(verified.record._id, stringField(body.pauseId, 100) ?? "");
  if (!pass) return c.json({ error: "Authentication required." }, 401);
  return c.json({ pass });
});

// Called by the app after Razorpay Checkout succeeds.
passRoutes.post("/verify", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ error: "Authentication required." }, 401);
  const body = await readJsonObject(c);
  if (!body) return invalidBody(c);
  const orderId = stringField(body.orderId, 100);
  const paymentId = stringField(body.paymentId, 100);
  const signature = stringField(body.signature, 200);
  if (!orderId || !paymentId || !signature || !isValidPaymentSignature(orderId, paymentId, signature)) {
    return c.json({ error: "This payment couldn't be confirmed. If you were charged, contact us and we'll sort it out." }, 400);
  }
  const pass = await completePassOrder(orderId, paymentId, verified.record._id.toString());
  if (!pass) return c.json({ error: "This payment doesn't belong to your account." }, 404);
  // The ad funnel: a payment whose signature was checked above. Step and funnel id only.
  await recordFunnelStep("purchase", funnelSessionOf(body.funnel));
  return c.json({ pass });
});

// Razorpay's server-to-server notice (Dashboard → Webhooks: payment.captured
// and order.paid), so a Pass is granted even if the app closed mid-payment.
passRoutes.post("/webhook", async (c) => {
  const raw = await c.req.text();
  if (!isValidWebhookSignature(raw, c.req.header("x-razorpay-signature") ?? "")) {
    return c.json({ error: "Invalid signature." }, 400);
  }
  try {
    const event = JSON.parse(raw) as {
      event?: string;
      payload?: { payment?: { entity?: { id?: string; order_id?: string } }; order?: { entity?: { id?: string } } };
    };
    const payment = event.payload?.payment?.entity;
    const orderId = event.payload?.order?.entity?.id ?? payment?.order_id;
    if ((event.event === "payment.captured" || event.event === "order.paid") && orderId && payment?.id) {
      await completePassOrder(orderId, payment.id);
    }
  } catch (error) {
    console.error("[pass] webhook failed:", error instanceof Error ? error.message : error);
    return c.json({ error: "Couldn't process this event." }, 500);
  }
  return c.json({ ok: true });
});

// Refunds (refund-store.ts): where their latest payment stands, and their
// request if they made one. `eligible`: paid, within REFUND_DAYS, and no
// request for that payment yet.
passRoutes.get("/refund", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ error: "Authentication required." }, 401);
  const userId = verified.record._id.toString();
  const order = await latestPaidOrder(userId);
  const request = order ? await (await refundsCollection()).findOne({ userId, orderId: order._id }) : null;
  return c.json({
    days: REFUND_DAYS,
    reasons: REFUND_REASONS.map((id) => ({ id, label: REFUND_REASON_LABEL[id] })),
    payment: order?.paidAt ? { amount: order.amount, paidAt: order.paidAt.toISOString(), withinWindow: withinRefundWindow(order.paidAt) } : null,
    eligible: Boolean(order?.paidAt && order.paymentId && withinRefundWindow(order.paidAt) && !request),
    request: request ? publicRefund(request) : null,
  });
});

passRoutes.post("/refund", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ error: "Authentication required." }, 401);
  const body = (await readJsonObject(c)) ?? {};
  const reason = (REFUND_REASONS as readonly unknown[]).includes(body.reason) ? (body.reason as RefundReason) : null;
  if (!reason) return c.json({ error: "Choose a reason." }, 400);
  const details = typeof body.details === "string" ? body.details.trim().slice(0, MAX_REFUND_DETAILS) : "";
  if (reason === "other" && details.length < 3) return c.json({ error: "Tell us a little more." }, 400);
  const userId = verified.record._id.toString();
  const order = await latestPaidOrder(userId);
  if (!order?.paidAt || !order.paymentId) return c.json({ error: "We couldn't find a payment on this account." }, 404);
  if (!withinRefundWindow(order.paidAt)) return c.json({ error: `Refunds are for ${REFUND_DAYS} days after paying. Write to us if something went wrong.` }, 409);
  const refunds = await refundsCollection();
  const request = {
    _id: new ObjectId(),
    userId,
    userEmail: verified.record.email,
    userName: verified.record.fullName ?? "",
    orderId: order._id,
    paymentId: order.paymentId,
    amount: order.amount,
    paidAt: order.paidAt,
    reason,
    details,
    status: "pending" as const,
    createdAt: new Date(),
  };
  // One request per payment, even with two taps at once (unique index).
  await refunds.createIndex({ orderId: 1 }, { unique: true });
  try {
    await refunds.insertOne(request);
  } catch {
    return c.json({ error: "You've already asked for a refund of this payment." }, 409);
  }
  await recordServerEvent("refund_requested", { userId: verified.record._id }, { reason });
  emailRequestReceived(request);
  return c.json({ request: publicRefund(request) }, 201);
});
