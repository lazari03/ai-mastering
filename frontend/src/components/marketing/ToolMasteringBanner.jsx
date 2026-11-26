"use client";

import Link from "next/link";
import { trackEvent } from "@/lib/analytics";
import { useLanguage } from "@/lib/i18n";
import { MASTERING_DROPZONE } from "@/lib/internalLinks";

export default function ToolMasteringBanner({ sourceTool }) {
  const { t } = useLanguage();
  return (
    <aside className="mt-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 rounded-xl border border-border-subtle bg-black/[0.035] px-4 py-3">
      <p className="m-0 text-sm leading-relaxed text-text-secondary">{t("toolMastering.body")}</p>
      <Link
        href={MASTERING_DROPZONE}
        onClick={() => trackEvent("free_tool_master_cta_clicked", { source_tool: sourceTool, destination: "homepage_dropzone" })}
        className="text-sm font-semibold text-text-primary underline decoration-black/25 underline-offset-4 hover:text-accent"
      >
        {t("toolMastering.link")} <span aria-hidden="true">→</span>
      </Link>
    </aside>
  );
}
