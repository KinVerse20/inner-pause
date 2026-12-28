import type { Metadata } from "next";

import { LegalPage, SupportEmail, type LegalSection } from "@/components/legal-page";

export const metadata: Metadata = { title: "Data deletion · Inner Pause" };

const sections: LegalSection[] = [
  {
    heading: "Delete your account in the app",
    body: (
      <>
        <p>Open Inner Pause, then go to You → Data &amp; Privacy → Delete account, and confirm.</p>
        <p>
          This removes your account and any Pass from our servers, and clears everything Inner Pause saved on that device: your journal,
          Moments, Practice and Pause history, and your settings. It can&apos;t be undone.
        </p>
      </>
    ),
  },
  {
    heading: "Ask us to delete it",
    body: (
      <p>
        If you can&apos;t open the app, write to <SupportEmail /> from the email address of your account and ask us to delete it. We aim
        to do it within 30 days and will reply when it&apos;s done.
      </p>
    ),
  },
  {
    heading: "Data on your other devices",
    body: (
      <p>
        Most of what you do in Inner Pause is saved only in the browser on your device. On any other phone or computer where you used
        it, clear Inner Pause&apos;s data there too: You → Data &amp; Privacy → Delete account, or clear the site&apos;s data in your
        browser settings.
      </p>
    ),
  },
  {
    heading: "What we keep",
    body: (
      <ul>
        <li>Payment records, for as long as the law requires (for example for tax and accounting).</li>
        <li>
          A scrambled (hashed) form of your email and a random device id, so the free Pauses stay one set per person. Neither can be
          turned back into your email or device.
        </li>
      </ul>
    ),
  },
  {
    heading: "Meta (Facebook and Instagram)",
    body: (
      <p>
        Inner Pause doesn&apos;t use Facebook Login. Our pages use Meta&apos;s Pixel to measure ads; it never sends your name, email or
        anything you write. To stop it, turn off &ldquo;Let Meta measure our Instagram ads&rdquo; in You → Data &amp; Privacy. What
        Meta itself keeps is covered by Meta&apos;s own settings and privacy policy.
      </p>
    ),
  },
];

export default function DataDeletionPage() {
  return (
    <LegalPage
      title="Data deletion"
      current="/data-deletion"
      intro={<p>How to delete your Inner Pause account and data.</p>}
      sections={sections}
    />
  );
}
