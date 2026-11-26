import HomeClient from "./HomeClient";
import { buildMetadata, organizationJsonLd, websiteJsonLd, brandJsonLd, faqJsonLd, JsonLd } from "@/lib/seo";
import { HOME_FAQ } from "@/content/homeFaq";

export const metadata = buildMetadata({
  title: "Auralith Forge — Release-Ready Audio Mastering & Adaptive DSP",
  description:
    "Master your music online with Adaptive DSP that analyzes your mix before deciding what to change—and what to leave alone. Loudness-matched A/B preview, stem-aware mastering, and reference matching.",
  path: "/",
  keywords: [
    "free online mastering",
    "online mastering free",
    "free mastering online",
    "free mastering",
    "mastering online free",
    "free online audio mastering",
    "online audio mastering",
    "online song mastering",
    "mastering music online",
    "master a song online free",
  ],
});

// Same text the visible FAQ renders (content/homeFaq.js feeds both), so the
// FAQPage structured data can't drift from what's on the page.
const FAQ_ITEMS = HOME_FAQ.map(({ q, a }) => ({ question: q, answer: a }));

export default function HomePage() {
  return (
    <>
      <JsonLd data={websiteJsonLd()} />
      <JsonLd data={brandJsonLd()} />
      <JsonLd data={organizationJsonLd()} />
      <JsonLd data={faqJsonLd(FAQ_ITEMS)} />
      <HomeClient />
    </>
  );
}
