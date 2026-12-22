import HomeClient from "./HomeClient";
import { buildMetadata, organizationJsonLd, websiteJsonLd, brandJsonLd, faqJsonLd, JsonLd } from "@/lib/seo";
import { HOME_FAQ } from "@/content/homeFaq";

export const metadata = buildMetadata({
  title: "Online Music Mastering — Free Preview | Auralith Forge",
  description:
    "Master your song online, compare the original and mastered audio for free, and get a release-ready WAV. Single-track mastering from €2.99. No subscription required.",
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
const FAQ_ITEMS = HOME_FAQ.slice(0, 3).map(({ q, a }) => ({ question: q, answer: a }));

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
