import type { Metadata } from "next";

import { PassPriceText } from "@/components/pass-price-text";

import { LegalPage, SupportEmail, type LegalSection } from "@/components/legal-page";

export const metadata: Metadata = { title: "Refund and cancellation policy · Inner Pause" };

const sections: LegalSection[] = [
  {
    heading: "Delivery",
    body: (
      <p>
        The Pass is a digital service. It&apos;s added to your account as soon as your payment is confirmed, usually within seconds.
        Nothing is shipped.
      </p>
    ),
  },
  {
    heading: "Cancellation",
    body: (
      <p>
        The Pass isn&apos;t an automatic subscription, so there&apos;s nothing to cancel: you pay for one year at a time, and it never
        renews or charges you again by itself. When the year ends, the Pass simply stops unless you buy another one.
      </p>
    ),
  },
  {
    heading: "Refunds",
    body: (
      <>
        <p>
          <strong>Full refund within 14 days, no questions asked.</strong> If the Pass isn&apos;t for you, ask within 14 days of paying
          and we refund the whole amount. Your Pass ends when the refund is made; everything you saved stays in your account.
        </p>
        <p>After 14 days we still refund you in full if:</p>
        <ul>
          <li>you were charged more than once for the same purchase;</li>
          <li>you were charged but the Pass wasn&apos;t added to your account, and we can&apos;t fix it;</li>
          <li>a problem on our side stops the Pass features from working, and we can&apos;t fix it within 7 days of you telling us.</li>
        </ul>
      </>
    ),
  },
  {
    heading: "How to ask for a refund",
    body: (
      <p>
        In the app, open You, then Inner Pause Pass, and tap <strong>Ask for a refund</strong>. Choose a reason, add a few words if you
        like, and send it. We email you when we get it and again when it&apos;s done, usually within 2 working days. You can also write
        to <SupportEmail /> with your account email.
      </p>
    ),
  },
  {
    heading: "How refunds are paid",
    body: (
      <p>
        Approved refunds go back to the way you paid, through Razorpay. They usually arrive within 5 to 7 working days, depending on your
        bank.
      </p>
    ),
  },
];

export default function RefundPolicyPage() {
  return (
    <LegalPage
      title="Refund and cancellation policy"
      current="/refund-policy"
      intro={
        <p>
          This policy covers the Inner Pause Pass: a payment of <PassPriceText /> for one year of every Pause and Pass feature.
        </p>
      }
      sections={sections}
    />
  );
}
