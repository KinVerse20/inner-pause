import type { Metadata } from "next";

import { OPERATOR_COUNTRY, OPERATOR_NAME } from "@inner-pause/shared";

import { LegalPage, SupportEmail, type LegalSection } from "@/components/legal-page";

export const metadata: Metadata = { title: "Contact · Inner Pause" };

const sections: LegalSection[] = [
  {
    heading: "Email us",
    body: (
      <p>
        For help with the app, your account, a payment, a refund or your data, write to <SupportEmail />. Please use the email address
        of your Inner Pause account, so we can find it.
      </p>
    ),
  },
  {
    heading: "From inside the app",
    body: <p>You can also report a problem from You → Help → Report a bug. A screenshot helps us fix it faster.</p>,
  },
  {
    heading: "Who runs Inner Pause",
    body: (
      <p>
        Inner Pause is run by {OPERATOR_NAME}, {OPERATOR_COUNTRY}.
      </p>
    ),
  },
];

export default function ContactPage() {
  return (
    <LegalPage
      title="Contact"
      current="/contact"
      intro={<p>We&apos;re happy to help. Here&apos;s how to reach us.</p>}
      sections={sections}
    />
  );
}
