import { Breadcrumbs, PageShell, PageHero, Section, CtaBand, Checklist } from "@/components/site/Page";
import { buildMetadata } from "@/lib/seo";
import EmailLink from "@/components/site/EmailLink";

export const metadata = buildMetadata({
  title: "Contact Mastering Support | Auralith Forge",
  description: "Get help with an upload, failed master, missing download, payment or ChatGPT connection. Contact Auralith Forge support by email.",
  path: "/contact",
});

export default function Page() {
  return (
    <PageShell>
      <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "Contact", href: "/contact" }]} />
      <PageHero eyebrow="Auralith Forge support" title="How can we help?" lead="Email us about your track, account or payment. If a master failed, we can investigate without asking you to upload the same file again."
        actions={<EmailLink className="break-all text-lg font-semibold underline underline-offset-4" />}
      />
      <Section title="What to include in your email">
        <Checklist items={[
          { title: "Upload or mastering issue.", body: "Tell us the file format, approximate time and time zone, and the last message you saw. Include a job ID if you have one." },
          { title: "Billing or downloads.", body: "Include the email you used at checkout and your receipt reference. Leave out card details." },
          { title: "ChatGPT connection.", body: "Tell us whether the issue happened during sign-in, upload or mastering. Keep private upload links and access tokens out of screenshots." },
        ]} />
      </Section>
      <CtaBand title="Looking for a quick answer?" primary={{ href: "/faq", label: "Read the FAQ" }} secondary={{ href: "/chatgpt", label: "Connect ChatGPT" }} />
    </PageShell>
  );
}
