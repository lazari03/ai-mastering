import { Breadcrumbs, PageShell, PageHero, Section, CtaBand, Steps } from "@/components/site/Page";
import { buildMetadata } from "@/lib/seo";
import Link from "next/link";

export const metadata = buildMetadata({
  title: "Master Music with ChatGPT | Auralith Forge",
  description: "Connect Auralith Forge to ChatGPT via MCP. Get a private upload link, start a master and check your track’s progress with example prompts.",
  path: "/chatgpt",
});

export default function Page() {
  return (
    <PageShell>
      <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "ChatGPT", href: "/chatgpt" }]} />
      <PageHero
        eyebrow="Auralith Forge for ChatGPT"
        title="Master your music from a conversation"
        lead="Ask ChatGPT for an upload link. Auralith Forge processes the audio, and you can check the result in the same chat."
        actions={<a className="rounded-full bg-black px-6 py-3 font-semibold text-white" href="https://chatgpt.com/">Open ChatGPT ↗</a>}
        aside={
          <div className="rounded-3xl bg-dark-bg p-7 text-dark-text-primary">
            <p className="text-xs uppercase tracking-widest">Try this after connecting</p>
            <blockquote className="mt-5 text-xl leading-relaxed">“Ask Auralith Forge how many masters I have left. Then give me an upload link for my new single. Wait for me to confirm before you start.”</blockquote>
          </div>
        }
      />
      <Section title="Connect your account" intro="You need an Auralith Forge account and a ChatGPT workspace that allows custom MCP apps and write actions.">
        <Steps steps={[
          ["01", "Add Auralith Forge", "In ChatGPT’s app settings, select Auralith Forge if your workspace already offers it. Otherwise, use the custom app option or ask your workspace admin to add it."],
          ["02", "Authorize the connection", "Use OAuth and sign in to Auralith Forge. Review the requested account and mastering permissions before approving."],
          ["03", "Check your account", "Select the connected app in a chat and ask it to list your recent masters. Check that you connected the right account before uploading."],
        ]} />
        <div className="mt-6 rounded-2xl border border-black/10 p-5">
          <p className="font-semibold">MCP server URL</p>
          <code className="mt-2 block select-all break-all">https://auralithforge.app/mcp</code>
          <a className="mt-4 inline-block underline underline-offset-4" href="https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt">OpenAI’s custom app setup guide ↗</a>
        </div>
      </Section>
      <Section title="From upload to finished track" intro="Open the single-use link in your chat and upload your mix there. If it expires, ask for a new link. Starting a master uses your Auralith Forge allowance.">
        <div className="grid gap-4 sm:grid-cols-2">
          {["I’ve uploaded the final mix. Start mastering it with Auralith Forge.", "Is my master ready? If it’s finished, show me the download link."].map((prompt) => (
            <blockquote key={prompt} className="rounded-2xl bg-black/[0.04] p-6 text-lg">“{prompt}”</blockquote>
          ))}
        </div>
        <Link href="/contact" className="mt-6 inline-block underline">Get help connecting</Link>
      </Section>
      <CtaBand title="Prefer to listen first?" body="Compare your original mix with a free mastered preview in your browser." primary={{ href: "/#mastering-dropzone", label: "Preview a track" }} secondary={{ href: "/pricing", label: "See pricing" }} />
    </PageShell>
  );
}
