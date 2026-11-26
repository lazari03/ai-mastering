"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import LogoMark from "@/components/brand/LogoMark";
import LanguageSwitch from "@/components/brand/LanguageSwitch";
import { useLanguage } from "@/lib/i18n";
import { CTA, MASTERING_DROPZONE } from "@/lib/internalLinks";
import { loc, STUDIO_GROUPS } from "@/lib/studio";
import { trackEvent } from "@/lib/analytics";

const FREE_TOOLS = STUDIO_GROUPS.find(({ key }) => key === "analyze").tools;
const NAV_LINK_CLASS = "inline-flex min-h-10 items-center rounded-full px-2 text-[13px] font-medium text-text-secondary hover:bg-black/[0.045] hover:text-text-primary sm:px-3";

export default function SiteHeader() {
  const { lang, setLang, t } = useLanguage();
  const pathname = usePathname();
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsRef = useRef(null);
  const triggerRef = useRef(null);
  const toolsId = useId();

  useEffect(() => setToolsOpen(false), [pathname]);

  useEffect(() => {
    if (!toolsOpen) return;
    const dismiss = (event) => {
      if (!toolsRef.current?.contains(event.target)) setToolsOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [toolsOpen]);

  return (
    <header className="sticky top-2 z-50 mb-2 sm:top-4">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-full focus:bg-text-primary focus:px-4 focus:py-2 focus:text-sm focus:text-bg">
        {t("nav.skip")}
      </a>
      <div className="mx-auto grid max-w-[1232px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 rounded-2xl border border-border-subtle bg-bg/[0.95] px-2.5 py-2 shadow-[var(--shadow-ambient-lifted)] backdrop-blur-xl sm:px-4 lg:grid-cols-[1fr_auto_1fr] lg:rounded-full">
        <Link href="/" className="flex w-fit items-center gap-2 text-text-primary" aria-label="Auralith Forge">
          <LogoMark size={22} />
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] sm:text-[13px] sm:tracking-[0.22em]">
            Auralith <span className="font-normal text-text-secondary">Forge</span>
          </span>
        </Link>

        <nav aria-label={t("nav.primary")} className="col-span-2 row-start-2 flex items-center justify-between border-t border-border-subtle sm:justify-center sm:gap-3 lg:col-span-1 lg:row-start-1 lg:border-0">
          <Link href={MASTERING_DROPZONE} className={NAV_LINK_CLASS}>{t("nav.mastering")}</Link>
          <div
            ref={toolsRef}
            className="relative"
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setToolsOpen(false);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape" && toolsOpen) {
                setToolsOpen(false);
                triggerRef.current?.focus();
              }
            }}
          >
            <button
              ref={triggerRef}
              type="button"
              aria-expanded={toolsOpen}
              aria-controls={toolsId}
              onClick={() => setToolsOpen((open) => !open)}
              className={`${NAV_LINK_CLASS} gap-1.5 whitespace-nowrap`}
            >
              {t("nav.freeTools")}
              <span aria-hidden="true" className={toolsOpen ? "rotate-180" : ""}>⌄</span>
            </button>
            <ul id={toolsId} hidden={!toolsOpen} className="absolute left-1/2 top-full z-10 m-0 min-w-[220px] -translate-x-1/2 list-none rounded-2xl border border-border-subtle bg-bg p-2 shadow-[var(--shadow-ambient-lifted)]">
              {FREE_TOOLS.map((tool) => (
                <li key={tool.key}>
                  <Link
                    href={tool.href}
                    aria-current={pathname === tool.href ? "page" : undefined}
                    onClick={() => setToolsOpen(false)}
                    className="block rounded-xl px-3 py-2.5 text-sm text-text-primary hover:bg-black/[0.045] aria-[current=page]:font-semibold"
                  >
                    {loc(tool.name, lang)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <Link href="/#pricing" className={NAV_LINK_CLASS}>{t("nav.pricing")}</Link>
        </nav>

        <div className="col-start-2 row-start-1 flex items-center justify-end gap-2 lg:col-start-3">
          <LanguageSwitch lang={lang} setLang={setLang} />
          <Link
            href={CTA.signup}
            onClick={() => trackEvent("cta_click", { cta_id: "open_app", location: "header" })}
            className="inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-text-primary px-3 text-[11px] font-semibold text-bg hover:opacity-90 sm:px-4 sm:text-xs"
          >
            {t("nav.openApp")} <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
