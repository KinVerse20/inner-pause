import { APP_NAME, SUPPORT_EMAIL } from "@inner-pause/shared";
import { ObjectId, type Collection } from "mongodb";

import { adminEmails } from "./admin/admins";
import { escapeHtml, mailerConfigured, sendMail } from "./mailer";
import { getDb } from "./mongo";

// Refunds (founder, 23 Dec 2026): a full refund within REFUND_DAYS of
// paying, no questions asked. The user asks in the app (You → Pass) with a
// reason; the founder gets an email (REFUND_NOTIFY_EMAIL, never shown to the
// user; else the admins) and the request in Admin → Refunds, where they
// refund it (through Razorpay) or decline it. Each step emails the user.

export const REFUND_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

export const REFUND_REASONS = ["didnt-help", "too-expensive", "not-working", "by-mistake", "other"] as const;
export type RefundReason = (typeof REFUND_REASONS)[number];
export const REFUND_REASON_LABEL: Record<RefundReason, string> = {
  "didnt-help": "It didn't help me",
  "too-expensive": "It costs too much",
  "not-working": "Something didn't work",
  "by-mistake": "I paid by mistake",
  other: "Something else",
};
export const MAX_REFUND_DETAILS = 1000;

export type RefundStatus = "pending" | "refunded" | "declined";

export interface RefundRequestDocument {
  _id: ObjectId;
  /** Cleared (null) if the account is deleted. */
  userId: string | null;
  userEmail: string;
  userName: string;
  orderId: string;
  paymentId: string;
  /** In paise. */
  amount: number;
  paidAt: Date;
  reason: RefundReason;
  details: string;
  status: RefundStatus;
  createdAt: Date;
  decidedAt?: Date;
  decidedBy?: string;
  /** The admin's words to the user, when declined. */
  adminNote?: string;
  razorpayRefundId?: string;
}

export async function refundsCollection(): Promise<Collection<RefundRequestDocument>> {
  return (await getDb()).collection<RefundRequestDocument>("refund_requests");
}

/** Whether a payment made at `paidAt` can still be refunded. */
export const withinRefundWindow = (paidAt: Date, now = new Date()) => now.getTime() - paidAt.getTime() <= REFUND_DAYS * DAY_MS;

/** Where the founder is told about a request: REFUND_NOTIFY_EMAIL, else the admins. Never sent to the app. */
export function refundNotifyTo() {
  const set = (process.env.REFUND_NOTIFY_EMAIL ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return set.length ? set : adminEmails();
}

export const rupeesOf = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;

export function publicRefund(request: RefundRequestDocument) {
  return {
    id: request._id.toString(),
    status: request.status,
    reason: request.reason,
    reasonLabel: REFUND_REASON_LABEL[request.reason],
    details: request.details,
    amount: request.amount,
    paidAt: request.paidAt.toISOString(),
    createdAt: request.createdAt.toISOString(),
    decidedAt: request.decidedAt?.toISOString() ?? null,
    note: request.adminNote ?? null,
  };
}

const appUrl = () => (process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

/** Emails, sent in the background: a failure is logged, never shown to the user. */
function send(message: Parameters<typeof sendMail>[0], what: string) {
  if (!mailerConfigured()) {
    console.log(`[refunds] (no SMTP here) would email "${message.subject}"`);
    return;
  }
  sendMail(message).catch((error) => console.error(`[refunds] ${what} email failed:`, error instanceof Error ? error.message : error));
}

export function emailRequestReceived(request: RefundRequestDocument) {
  const to = refundNotifyTo();
  if (to.length) {
    send(
      {
        to: to.join(", "),
        replyTo: request.userEmail,
        subject: `${APP_NAME} refund request from ${request.userName || request.userEmail}`,
        text: [
          `${request.userName || "A user"} <${request.userEmail}> asked for a refund of ${rupeesOf(request.amount)}.`,
          "",
          `Reason: ${REFUND_REASON_LABEL[request.reason]}`,
          request.details ? `In their words: ${request.details}` : "No other words.",
          "",
          `Paid: ${request.paidAt.toISOString().slice(0, 10)} (payment ${request.paymentId})`,
          "",
          `Refund or decline it: ${appUrl()}/admin`,
        ].join("\n"),
      },
      "founder notice",
    );
  }
  send(
    {
      to: request.userEmail,
      subject: `We got your ${APP_NAME} refund request`,
      text: [
        `Hi${request.userName ? ` ${request.userName}` : ""},`,
        "",
        `We got your request for a refund of ${rupeesOf(request.amount)}. We'll look at it within 2 working days and email you as soon as it's done.`,
        "",
        `Questions? Write to ${SUPPORT_EMAIL}.`,
      ].join("\n"),
      html: `<p>Hi${request.userName ? ` ${escapeHtml(request.userName)}` : ""},</p><p>We got your request for a refund of ${rupeesOf(request.amount)}. We'll look at it within 2 working days and email you as soon as it's done.</p><p>Questions? Write to <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.</p>`,
    },
    "received",
  );
}

export function emailRefunded(request: RefundRequestDocument) {
  send(
    {
      to: request.userEmail,
      subject: `Your ${APP_NAME} refund is on its way`,
      text: [
        `Hi${request.userName ? ` ${request.userName}` : ""},`,
        "",
        `We've refunded ${rupeesOf(request.amount)} to the way you paid. It usually arrives within 5 to 7 working days, depending on your bank.`,
        "",
        "Your Pass has ended. Everything you saved stays in your account, and you're welcome back any time.",
        "",
        `Questions? Write to ${SUPPORT_EMAIL}.`,
      ].join("\n"),
    },
    "refunded",
  );
}

export function emailDeclined(request: RefundRequestDocument, note: string) {
  send(
    {
      to: request.userEmail,
      subject: `About your ${APP_NAME} refund request`,
      text: [`Hi${request.userName ? ` ${request.userName}` : ""},`, "", "We looked at your refund request and can't refund this payment.", "", note, "", `Questions? Write to ${SUPPORT_EMAIL}.`].join("\n"),
    },
    "declined",
  );
}
