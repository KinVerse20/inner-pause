import type { Metadata } from "next";

import { OPERATOR_COUNTRY, OPERATOR_NAME } from "@inner-pause/shared";

import { LegalPage, SupportEmail, type LegalSection } from "@/components/legal-page";

export const metadata: Metadata = { title: "Privacy Policy · Inner Pause" };

const sections: LegalSection[] = [
  {
    heading: "What stays on your device",
    body: (
      <>
        <p>
          Most of what you do in Inner Pause is saved only in the browser on your device: what you write in Tell and your Journal, your
          Moments, your Practice answers, your Pause history and your preferences. We don&apos;t receive or store these on our servers.
        </p>
        <p>
          Clearing your browser&apos;s data, or using You → Data &amp; Privacy, removes them. If you turn on offline mode, Pause sounds and
          app screens are also stored on your device.
        </p>
      </>
    ),
  },
  {
    heading: "What we collect",
    body: (
      <ul>
        <li>
          <strong>Your account</strong>, if you create one: your email address, and optionally your name and mobile number, plus your
          password. Your password is stored only as a one-way hash, never in readable form. If you tick &ldquo;Send me tips and reminders on
          WhatsApp&rdquo; when you sign up, we keep that choice and when you made it.
        </li>
        <li>
          <strong>Inner Pause Pass purchases</strong>: the order and payment reference, the amount, the date and when your Pass ends.
          Payments are handled by Razorpay. We never see or store your card, UPI or bank details.
        </li>
        <li>
          <strong>Text you send to find a Pause</strong>: when you use Tell, what you write is sent to our server so it can choose a
          fitting Pause. It&apos;s used for that moment only and isn&apos;t stored on our servers.
        </li>
        <li>
          <strong>Technical information</strong>: our servers keep standard logs, such as IP address, browser type and the time of a
          request, to keep the service running and secure.
        </li>
        <li>
          <strong>One essential cookie</strong> keeps you signed in.
        </li>
        <li>
          <strong>How the app is used</strong>: we count visits and steps such as opening the page, signing up, starting and finishing a
          Pause, installing the app, allowing notifications and buying the Pass, on our own servers. Each count carries a random id your
          browser keeps (and your account id once you sign in), the kind of device and browser, whether the app was opened as installed,
          and the ad or link that brought you (its utm tags and Meta&apos;s click id). Never your name, email, phone number, how you feel,
          or anything you write or say.
        </li>
        <li>
          <strong>Ads measurement (Meta Pixel)</strong>: our pages load Meta&apos;s Pixel so we can see which Instagram and Facebook
          ads work. It tells Meta that a page was viewed, and these steps only: the landing page was seen, the free Calm Pause started
          and finished, someone signed up, the payment screen opened, and a Pass was bought (with the amount, in rupees). Meta gets the
          page address, your browser&apos;s details and its own cookie. It never gets your name, email, phone number, how you feel,
          anything you write or say, or anything about your health. To stop it, turn off &ldquo;Let Meta measure our Instagram
          ads&rdquo; in You &rarr; Data &amp; Privacy, or block Meta&apos;s cookies in your browser. PostHog, if we use it, runs only
          if you agree.
        </li>
        <li>
          <strong>Your free Pauses</strong>: every new account gets any 2 Pauses free. So that it&apos;s one per person, we keep a scrambled
          (hashed) form of your email address and a random id for your device. Neither can be turned back into your email or device.
        </li>
        <li>
          <strong>Notifications</strong>, if you turn them on: your browser&apos;s push address for this device, your reminder time and
          time zone, and your Practice path, so the reminder arrives at your time. By default the reminder on your lock screen doesn&apos;t
          name your path or task.
        </li>
      </ul>
    ),
  },
  {
    heading: "How we use it",
    body: (
      <>
        <ul>
          <li>To run the app and your account, and to sign you in.</li>
          <li>To send you a link when you ask to reset your password, and to tell you before your free trial or Pass ends.</li>
          <li>If you agreed to it, to send you tips and reminders on WhatsApp. Reply STOP or write to us to end them.</li>
          <li>To understand which parts of the app help people, and how well our ads work.</li>
          <li>To take payment for the Pass, confirm it and keep it on your account.</li>
          <li>To answer you when you contact us.</li>
          <li>To keep Inner Pause secure and prevent misuse, and to meet our legal obligations.</li>
        </ul>
        <p>We don&apos;t sell your information.</p>
      </>
    ),
  },
  {
    heading: "Who we share it with",
    body: (
      <>
        <p>Only with the service providers that help us run Inner Pause, for the purposes above:</p>
        <ul>
          <li>
            <strong>Razorpay</strong>, to process Pass payments.
          </li>
          <li>
            <strong>Amazon Web Services and MongoDB Atlas</strong>, which host our servers, database and files.
          </li>
          <li>
            <strong>Our email provider</strong>, to send password reset and trial or Pass reminder emails.
          </li>
          <li>
            <strong>Meta</strong>, to measure our ads as described above, and <strong>PostHog</strong>, only if you agree.
          </li>
          <li>
            <strong>Your browser&apos;s push service</strong> (Google, Apple or Mozilla, depending on your browser), to deliver reminders
            you turned on. The reminder&apos;s words are encrypted so only your device can read them.
          </li>
          <li>
            <strong>A WhatsApp messaging provider</strong>, only if you agreed to WhatsApp tips: your mobile number, to send them.
          </li>
          <li>
            <strong>OpenAI</strong>, only when AI-assisted matching is turned on: the text you share in Tell is sent to choose a Pause.
            Under OpenAI&apos;s API terms, it isn&apos;t used to train their models.
          </li>
        </ul>
        <p>
          We also share information if the law requires it. Some providers may process information outside {OPERATOR_COUNTRY}, with
          appropriate safeguards.
        </p>
      </>
    ),
  },
  {
    heading: "How long we keep it",
    body: (
      <ul>
        <li>Your account information: until you delete your account.</li>
        <li>
          Payment records: as long as the law requires, for example for tax and accounting. When you delete your account, they&apos;re
          kept without being linked to you.
        </li>
        <li>Server logs: for a limited period, then deleted.</li>
        <li>Counts of visits and steps (first-party analytics): about 13 months, then deleted automatically.</li>
        <li>The record of events sent to Meta: 14 days.</li>
        <li>
          The hashed email and device id that keep the free Pauses to one set per person: kept after you delete your account, so a new
          account doesn&apos;t get them again; the device id stops counting after 90 days. Neither says who you are.
        </li>
        <li>Notification settings: until you turn reminders off, finish your path, or the browser stops accepting them.</li>
        <li>Password reset links: they stop working after 1 hour.</li>
      </ul>
    ),
  },
  {
    heading: "Your rights",
    body: (
      <>
        <p>Under India&apos;s Digital Personal Data Protection Act, 2023, you can:</p>
        <ul>
          <li>see and correct your account information (You → Account);</li>
          <li>export the data stored on your device (You → Data &amp; Privacy → Export);</li>
          <li>
            delete your account, which removes it from our servers along with the data on that device (You → Data &amp; Privacy → Delete
            account);
          </li>
          <li>withdraw your consent at any time, by deleting your account and data;</li>
          <li>nominate someone to use these rights for you if you die or become unable to;</li>
          <li>raise a concern with us, and if you&apos;re not satisfied, with the Data Protection Board of India.</li>
        </ul>
        <p>
          To use any of these, write to <SupportEmail />. We aim to respond within 30 days.
        </p>
      </>
    ),
  },
  {
    heading: "Children",
    body: (
      <p>
        Inner Pause is for people aged 18 and over. We don&apos;t knowingly collect information from children. If you think a child has
        created an account, contact us and we&apos;ll delete it.
      </p>
    ),
  },
  {
    heading: "Security",
    body: (
      <p>
        We use encrypted connections (HTTPS), hashed passwords and restricted access to protect your information. No system is perfectly
        secure, so please choose a strong password and keep your device locked.
      </p>
    ),
  },
  {
    heading: "Changes to this policy",
    body: <p>If we make important changes, we&apos;ll update the date above and let you know in the app before they apply.</p>,
  },
  {
    heading: "Contact and grievances",
    body: (
      <p>
        Inner Pause is operated by {OPERATOR_NAME} in {OPERATOR_COUNTRY}, who also handles privacy questions and grievances. Write to{" "}
        <SupportEmail />.
      </p>
    ),
  },
];

export default function PrivacyPolicyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      current="/privacy-policy"
      intro={
        <p>
          Inner Pause is a wellness app operated by {OPERATOR_NAME} in {OPERATOR_COUNTRY} (&ldquo;we&rdquo;, &ldquo;us&rdquo;). This
          policy explains what information Inner Pause handles, why, and the choices you have.
        </p>
      }
      sections={sections}
    />
  );
}
