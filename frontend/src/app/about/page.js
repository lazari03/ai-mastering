import Link from "next/link";

import { Breadcrumbs, CtaBand, Faq, PageHero, PageShell, Section, Steps } from "@/components/site/Page";
import { PRODUCT, SUPPORTED_FORMATS_TEXT } from "@/lib/product";
import { CTA } from "@/lib/internalLinks";
import { buildMetadata, JsonLd, faqJsonLd, aboutPageJsonLd, SOCIAL_PROFILES, SITE_NAME, SITE_URL } from "@/lib/seo";

const ABOUT_TITLE = `About ${SITE_NAME} — Online Mastering That Listens First`;
const ABOUT_DESCRIPTION =
  "Auralith Forge is an online mastering engine that measures your mix before it changes anything. Learn how it works, what it does with your files, and what it will not do.";

export const metadata = buildMetadata({
  title: ABOUT_TITLE,
  description: ABOUT_DESCRIPTION,
  path: "/about",
  keywords: ["about auralith forge", "how online mastering works", "ai mastering engine"],
});

// Every claim here comes from lib/product.js or describes behaviour stated
// elsewhere on the site (retention, preview length, free master) — nothing
// about the team or company history is asserted that the repo can't back up.
const PRINCIPLES = [
  ["01", "Measure first", "Spectrum, loudness, true peak, dynamics and stereo image are measured before any processing is chosen. A healthy mix is changed very little."],
  ["02", "Fair comparison", "Before/after playback is level-matched, so a louder file never wins the A/B just by being louder."],
  ["03", "Your files stay yours", `Uploads, masters and previews are permanently deleted ${PRODUCT.retentionHours} hours after creation. There is no long-term audio storage.`],
];

const FACTS = [
  { title: "Free to try", body: `A ${PRODUCT.previewSeconds}-second mastered preview needs no account. ${PRODUCT.freeMasters} full-length master is free with an account, no card.` },
  { title: "Formats", body: `${SUPPORTED_FORMATS_TEXT} in, up to ${PRODUCT.maxUploadMb} MB. WAV or MP3 out.` },
  { title: "Hear the delivery", body: `Codec previews (${PRODUCT.codecPreviews.join(", ")}) show what a listener hears after streaming compression.` },
  { title: "Free analysis tools", body: "Loudness meter, chord, key and BPM detection are free and unlimited." },
];

const LIMITS = [
  "It is an automated engine, not a human mastering engineer. There is no one reviewing your track.",
  "It will not fix a problem mix. Mastering polishes a finished mix; balance and arrangement issues belong in the mix.",
  "It does not keep your audio. Download what you need within the retention window.",
];

const FAQ_ITEMS = [
  {
    question: "Who is Auralith Forge for?",
    answer: "Independent artists, producers and engineers who want a release-ready master quickly, and who want to hear the result on their own track before paying.",
  },
  {
    question: "Does a person listen to my music?",
    answer: "No. Files are processed automatically and permanently deleted after " + PRODUCT.retentionHours + " hours.",
  },
  {
    question: "How do I get in touch?",
    answer: "Use the contact section on the homepage.",
  },
];

export default function AboutPage() {
  return (
    <PageShell>
      <JsonLd data={aboutPageJsonLd({ name: ABOUT_TITLE, description: ABOUT_DESCRIPTION })} />
      <JsonLd data={faqJsonLd(FAQ_ITEMS)} />

      <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "About", href: "/about" }]} />

      <PageHero
        eyebrow="About"
        title="Mastering that listens before it touches anything"
        lead="Auralith Forge is an online mastering engine for people who release their own music. It measures your mix, decides what it actually needs, and lets you hear the difference before you pay."
        actions={
          <>
            <Link href={CTA.signup} className="btn-primary">
              Master a track free <span aria-hidden="true">→</span>
            </Link>
            <Link href={CTA.pricing} className="btn-secondary">
              See pricing
            </Link>
          </>
        }
      />

      <Section title="What we care about">
        <Steps steps={PRINCIPLES} />
      </Section>

      <Section title="At a glance">
        <ul className="m-0 grid list-none gap-px overflow-hidden rounded-2xl border border-border-subtle bg-border-subtle p-0 sm:grid-cols-2">
          {FACTS.map((f) => (
            <li key={f.title} className="bg-bg p-6">
              <h3 className="m-0 text-[17px] font-semibold text-text-primary">{f.title}</h3>
              <p className="mt-2 text-[15px] leading-[1.65] text-text-secondary">{f.body}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="What it is not" intro="Knowing the limits helps you decide whether it fits your track.">
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {LIMITS.map((item) => (
            <li key={item} className="flex gap-3 text-[16px] leading-[1.65] text-text-secondary">
              <span aria-hidden="true" className="mt-[3px] text-text-primary">—</span>
              {item}
            </li>
          ))}
        </ul>
      </Section>

      <Section title="The basics" intro="The same details everywhere Auralith Forge appears.">
        <dl className="m-0 grid gap-x-10 gap-y-4 text-[16px] sm:grid-cols-[10rem_minmax(0,1fr)]">
          <dt className="font-semibold text-text-primary">Name</dt>
          <dd className="m-0 text-text-secondary">{SITE_NAME}</dd>
          <dt className="font-semibold text-text-primary">What it is</dt>
          <dd className="m-0 text-text-secondary">A web application for online audio mastering, stem separation, and chord, key and BPM analysis.</dd>
          <dt className="font-semibold text-text-primary">Website</dt>
          <dd className="m-0 text-text-secondary">
            <a href={SITE_URL} className="text-link">{SITE_URL.replace("https://", "")}</a>
          </dd>
          {SOCIAL_PROFILES.length ? (
            <>
              <dt className="font-semibold text-text-primary">Official profiles</dt>
              <dd className="m-0">
                <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                  {SOCIAL_PROFILES.map((url) => (
                    <li key={url}>
                      <a href={url} rel="me noopener" className="text-link">{url.replace("https://", "").replace(/\/$/, "")}</a>
                    </li>
                  ))}
                </ul>
              </dd>
            </>
          ) : null}
        </dl>
      </Section>

      <Section title="Questions">
        <Faq items={FAQ_ITEMS} />
      </Section>

      <CtaBand
        title="Hear it on your own track"
        body={`A ${PRODUCT.previewSeconds}-second mastered preview, no account needed.`}
        primary={{ href: "/#mastering-dropzone", label: "Try the free preview" }}
        secondary={{ href: CTA.pricing, label: "See pricing" }}
      />
    </PageShell>
  );
}
