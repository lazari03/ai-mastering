import { Breadcrumbs, PageShell, PageHero, Section, CtaBand, Faq } from "@/components/site/Page";
import { buildMetadata, JsonLd, faqJsonLd } from "@/lib/seo";
import { HOME_FAQ } from "@/content/homeFaq";

const items = HOME_FAQ.map(({ q, a }) => ({ question: q, answer: a }));

export const metadata = buildMetadata({
  title: "Online Music Mastering FAQ | Auralith Forge",
  description: "Find answers about audio formats, preparing a mix, previews, downloads and pricing for online music mastering with Auralith Forge.",
  path: "/faq",
});

export default function Page() {
  return (
    <PageShell>
      <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "FAQ", href: "/faq" }]} />
      <JsonLd data={faqJsonLd(items)} />
      <PageHero eyebrow="Help center" title="Music mastering FAQ" lead="Find out what to upload, how to preview a master and what happens to your files." />
      <Section title="Before and after mastering">
        <Faq items={items} />
      </Section>
      <CtaBand title="Still have a question?" primary={{ href: "/contact", label: "Contact support" }} secondary={{ href: "/chatgpt", label: "ChatGPT setup" }} />
    </PageShell>
  );
}
