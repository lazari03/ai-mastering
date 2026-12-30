import { Breadcrumbs, PageShell, PageHero, Section, CtaBand, Steps } from "@/components/site/Page";
import { buildMetadata } from "@/lib/seo";
import Link from "next/link";

export const metadata = buildMetadata({
  title: "Master Music with ChatGPT | Auralith Forge",
  description: "Connect Auralith Forge to ChatGPT via MCP. Attach your audio in ChatGPT, check available mastering credits and receive your paid master in the conversation.",
  path: "/chatgpt",
});

export default function Page() {
  return (
    <PageShell>
      <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "ChatGPT", href: "/chatgpt" }]} />
      <PageHero
        eyebrow="Auralith Forge for ChatGPT"
        title="Master your music from a conversation"
        lead="Attach your mix directly in ChatGPT, check your Auralith allowance and receive your mastered audio in the conversation with a paid plan or purchased master credit."
        actions={<a className="rounded-full bg-black px-6 py-3 font-semibold text-white" href="https://chatgpt.com/plugins/plugin_asdk_app_6aeb82d8c84c8191a513b7a28560db1c">Connect Auralith Forge in ChatGPT ↗</a>}
        aside={
          <div className="rounded-3xl bg-dark-bg p-7 text-dark-text-primary">
            <p className="text-xs uppercase tracking-widest">Try this after connecting</p>
            <blockquote className="mt-5 text-xl leading-relaxed">“Ask Auralith Forge how many masters I have left. I’ll attach my mix here. Wait for me to confirm before starting the master.”</blockquote>
          </div>
        }
      />
      <Section title="Connect your account" intro="You need an Auralith Forge account and a ChatGPT account or workspace that supports the integration. Account checks, loudness and chord/key/BPM analysis are free; mastering in ChatGPT requires a paid plan with remaining allowance or a purchased credit.">
        <Steps steps={[
          ["01", "Add Auralith Forge", "Open the official Auralith Forge listing above, then choose Connect. If your workspace requires approval, ask your administrator."],
          ["02", "Authorize the connection", "Use OAuth and sign in to Auralith Forge. Review the requested account and mastering permissions before approving."],
          ["03", "Check your account", "Ask Auralith Forge how many masters you have left. Attach your audio file in the conversation when you are ready."],
        ]} />
        <div className="mt-6 rounded-2xl border border-black/10 p-5">
          <p className="font-semibold">Developer fallback: custom MCP server URL</p>
          <code className="mt-2 block select-all break-all">https://auralithforge.app/mcp</code>
          <a className="mt-4 inline-block underline underline-offset-4" href="https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt">OpenAI’s custom app setup guide ↗</a>
        </div>
      </Section>
      <Section title="From upload to finished track" intro="Attach an audio file to the ChatGPT conversation and ask Auralith Forge to master it. Uploading does not use a credit; starting a master does. Free previews and the free trial are available exclusively on our website.">
        <div className="grid gap-4 sm:grid-cols-2">
          {["I’ve attached the final mix. Check my credits and master it for streaming.", "Is my master ready? If it’s finished, show me the download link."].map((prompt) => (
            <blockquote key={prompt} className="rounded-2xl bg-black/[0.04] p-6 text-lg">“{prompt}”</blockquote>
          ))}
        </div>
        <Link href="/contact" className="mt-6 inline-block underline">Get help connecting</Link>
      </Section>
      <CtaBand title="Prefer to listen first?" body="Compare your original mix with a free mastered preview in your browser." primary={{ href: "/#mastering-dropzone", label: "Preview a track" }} secondary={{ href: "/pricing", label: "See pricing" }} />
    </PageShell>
  );
}
