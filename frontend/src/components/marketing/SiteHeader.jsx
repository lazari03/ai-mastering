"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import LogoMark from "@/components/brand/LogoMark";
import LanguageSwitch from "@/components/brand/LanguageSwitch";
import { useLanguage } from "@/lib/i18n";
import { CTA, MASTERING_DROPZONE } from "@/lib/internalLinks";
import { loc, STUDIO_GROUPS } from "@/lib/studio";
import { trackEvent } from "@/lib/analytics";

const EASE = "ease-[cubic-bezier(0.32,0.72,0,1)]";

const NAV_LINKS = [
  { href: "/chatgpt", key: "ChatGPT", label: "ChatGPT" },
  { href: CTA.pricing, key: "nav.pricing" },
  { href: CTA.blog, key: "nav.blog" },
  { href: "/faq", key: "nav.faq" },
  { href: "/contact", key: "nav.contact" },
];

// Short glyphs per Studio group — gives the mega menu and the mobile
// accordion a scannable visual anchor without shipping an icon library.
const GROUP_ICONS = {
  master: "M3 12h2l2-6 3 12 3-9 2 5 2-2h4",
  analyze: "M4 19V9m5 10V5m5 14v-7m5 7V8",
  prepare: "M5 7h14M5 12h10M5 17h6",
  deliver: "M12 4v11m0 0-4-4m4 4 4-4M5 20h14",
};

function GroupIcon({ group, className = "" }) {
  return (
    <span aria-hidden="true" className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-black/[0.045] text-text-primary ${className}`}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d={GROUP_ICONS[group] || GROUP_ICONS.master} />
      </svg>
    </span>
  );
}

function Chevron({ open, className = "" }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 12 12" width="10" height="10" className={`transition-transform duration-300 ${open ? "rotate-180" : ""} ${className}`}>
      <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function ToolBadge({ tool, t }) {
  if (tool.appOnly) {
    return (
      <span className="rounded-full border border-border-subtle px-1.5 py-px text-[9px] font-medium uppercase tracking-[0.1em] text-text-secondary">
        {t("nav.appOnly")}
      </span>
    );
  }
  if (tool.key === "adaptive-mastering") return null;
  return (
    <span className="rounded-full bg-emerald-600/10 px-1.5 py-px text-[9px] font-semibold uppercase tracking-[0.1em] text-emerald-700">
      {t("nav.free")}
    </span>
  );
}

function trackOpenApp(location) {
  trackEvent("cta_click", { cta_id: "open_app", location });
}

/**
 * Site-wide header.
 *
 * Desktop (lg+): floating island — logo · Mastering · Studio mega menu
 * (every real tool, grouped Master / Analyze / Prepare / Deliver from
 * lib/studio.js) · Pricing · Guides · FAQ · Contact · language · sign in ·
 * Open App. The Studio panel opens on hover (pointer devices) or click,
 * and closes on Escape / outside click / navigation.
 *
 * Below xl: logo, a compact Open App and a menu button that opens a
 * full-screen sheet — primary task first ("Master a track"), then the
 * Studio as an accordion, then page links, then account + language.
 */
export default function SiteHeader() {
  const { lang, setLang, t } = useLanguage();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [openGroup, setOpenGroup] = useState("analyze");
  const [scrolled, setScrolled] = useState(false);
  const sentinelRef = useRef(null);
  const studioRef = useRef(null);
  const studioTriggerRef = useRef(null);
  const menuButtonRef = useRef(null);
  const sheetRef = useRef(null);
  const hoverTimer = useRef(null);
  const lastPointerType = useRef(null);
  const studioPanelId = useId();
  const sheetId = useId();

  // Show the glass strip behind the island once the page has scrolled.
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting), { threshold: 0 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Any navigation closes both menus.
  useEffect(() => {
    setMenuOpen(false);
    setStudioOpen(false);
  }, [pathname]);

  // Studio panel: Escape returns focus to the trigger; outside click closes.
  useEffect(() => {
    if (!studioOpen) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") {
        setStudioOpen(false);
        studioTriggerRef.current?.focus();
      }
    };
    const onPointer = (e) => studioRef.current && !studioRef.current.contains(e.target) && setStudioOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [studioOpen]);

  // Full-screen sheet: Escape closes, page behind is scroll-locked, focus
  // moves into the sheet and is restored to the menu button on close.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusTimer = window.setTimeout(() => sheetRef.current?.querySelector("a,button")?.focus(), 60);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
      window.clearTimeout(focusTimer);
    };
  }, [menuOpen]);

  // The sheet is a lg-only affordance; resizing past it must release the lock.
  useEffect(() => {
    if (!menuOpen || typeof window === "undefined") return undefined;
    const mq = window.matchMedia("(min-width: 1280px)");
    const onChange = (e) => e.matches && setMenuOpen(false);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, [menuOpen]);

  // Hover intent for the Studio panel on pointer devices only.
  const openOnHover = useCallback((e) => {
    if (e.pointerType !== "mouse") return;
    window.clearTimeout(hoverTimer.current);
    setStudioOpen(true);
  }, []);
  const closeOnLeave = useCallback((e) => {
    if (e.pointerType !== "mouse") return;
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setStudioOpen(false), 160);
  }, []);
  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);

  const isActive = (href) => href !== "/" && !href.startsWith("/#") && pathname?.startsWith(href.split("?")[0]);
  const studioActive = STUDIO_GROUPS.some((g) => g.tools.some((tool) => !tool.appOnly && isActive(tool.href))) || isActive("/tools");
  const closeMenu = () => setMenuOpen(false);
  const sheetTab = menuOpen ? 0 : -1;

  const navItemClass = (active) =>
    `relative flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] transition-colors duration-300 hover:bg-black/[0.045] hover:text-text-primary ${
      active ? "text-text-primary" : "text-text-secondary"
    }`;
  const activeDot = <span aria-hidden="true" className="absolute -bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-text-primary" />;

  return (
    <>
      <div ref={sentinelRef} aria-hidden="true" className="h-px w-full" />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-full focus:bg-text-primary focus:px-4 focus:py-2 focus:text-sm focus:text-bg">
        {t("nav.skip")}
      </a>

      <header className="sticky top-3 z-50 mb-2 sm:top-5">
        {/* Soft glass strip that fades in behind the island after scroll. */}
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-x-0 top-0 -z-10 h-28 transition-opacity duration-500 ${EASE} ${scrolled ? "opacity-100" : "opacity-0"}`}
          style={{
            backdropFilter: "blur(14px)",
            WebkitBackdropFilter: "blur(14px)",
            maskImage: "linear-gradient(to bottom, #000 60%, transparent 100%)",
            WebkitMaskImage: "linear-gradient(to bottom, #000 60%, transparent 100%)",
          }}
        />

        <div
          ref={studioRef}
          className={`relative mx-auto flex max-w-[1232px] items-center justify-between gap-3 rounded-full border border-black/[0.07] bg-bg/[0.92] py-2 pl-4 pr-2 backdrop-blur-xl transition-shadow duration-500 sm:pl-5 ${
            scrolled
              ? "shadow-[0_1px_2px_rgba(36,32,26,0.05),0_16px_40px_-14px_rgba(36,32,26,0.22)]"
              : "shadow-[0_1px_2px_rgba(36,32,26,0.04),0_12px_32px_-12px_rgba(36,32,26,0.14)]"
          }`}
        >
          <Link href="/" className="flex min-w-0 shrink items-center gap-2 text-text-primary sm:gap-2.5" aria-label="Auralith Forge — home">
            <LogoMark size={22} />
            <span className="text-[12px] font-semibold uppercase tracking-[0.18em] sm:text-[13px] sm:tracking-[0.22em]">
              Auralith <span className="font-normal text-text-secondary max-[379px]:hidden">Forge</span>
            </span>
          </Link>

          {/* Desktop primary nav */}
          <nav aria-label={t("nav.primary")} className="hidden items-center gap-0.5 xl:flex">
            <Link href="/ai-mastering-online" aria-current={pathname === "/ai-mastering-online" ? "page" : undefined} className={navItemClass(pathname === "/ai-mastering-online")}>
              {t("nav.mastering")}
            </Link>
            <div onPointerEnter={openOnHover} onPointerLeave={closeOnLeave}>
              <button
                ref={studioTriggerRef}
                type="button"
                aria-expanded={studioOpen}
                aria-controls={studioPanelId}
                onPointerDown={(e) => {
                  lastPointerType.current = e.pointerType;
                }}
                onClick={() => {
                  // With a mouse, hover already opened it — a click must not
                  // toggle it shut under the cursor. Touch/keyboard toggle.
                  if (lastPointerType.current === "mouse") setStudioOpen(true);
                  else setStudioOpen((v) => !v);
                  lastPointerType.current = null;
                }}
                className={`${navItemClass(studioActive)} ${studioOpen ? "bg-black/[0.045] text-text-primary" : ""}`}
              >
                {t("nav.studio")}
                <Chevron open={studioOpen} />
                {studioActive ? activeDot : null}
              </button>
            </div>
            {NAV_LINKS.map((link) => {
              const active = isActive(link.href);
              return (
                <Link key={link.key} href={link.href} aria-current={active ? "page" : undefined} className={navItemClass(active)}>
                  {link.label || t(link.key)}
                  {active ? activeDot : null}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2.5">
            <div className="hidden md:block">
              <LanguageSwitch lang={lang} setLang={setLang} />
            </div>
            <Link href={CTA.signin} className="hidden rounded-full px-2 py-1.5 text-[13px] text-text-secondary transition hover:text-text-primary md:inline-flex">
              {t("nav.signin")}
            </Link>
            <Link
              href={CTA.signup}
              onClick={() => trackOpenApp("header")}
              className={`group flex items-center gap-2 whitespace-nowrap rounded-full bg-text-primary py-1.5 pl-3.5 pr-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-bg transition-transform duration-500 ${EASE} active:scale-[0.98] sm:gap-2.5 sm:pl-5 sm:text-xs sm:tracking-[0.12em]`}
            >
              {t("nav.openApp")}
              <span
                aria-hidden="true"
                className={`flex h-6 w-6 items-center justify-center rounded-full bg-bg/15 text-[12px] transition-transform duration-500 ${EASE} group-hover:-translate-y-px group-hover:translate-x-0.5 sm:h-7 sm:w-7 sm:text-[13px]`}
              >
                ↗
              </span>
            </Link>
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-controls={sheetId}
              aria-label={menuOpen ? t("app.closeMenu") : t("app.menu")}
              className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-black/[0.045] transition-transform duration-500 ${EASE} active:scale-95 sm:h-10 sm:w-10 xl:hidden`}
            >
              <span className={`absolute h-px w-4 bg-text-primary transition-transform duration-500 ${EASE} ${menuOpen ? "rotate-45" : "-translate-y-[3px]"}`} />
              <span className={`absolute h-px w-4 bg-text-primary transition-transform duration-500 ${EASE} ${menuOpen ? "-rotate-45" : "translate-y-[3px]"}`} />
            </button>
          </div>

          {/* Studio mega menu (desktop). */}
          <div
            id={studioPanelId}
            onPointerEnter={openOnHover}
            onPointerLeave={closeOnLeave}
            className={`absolute left-0 right-0 top-[calc(100%+10px)] hidden overflow-hidden rounded-[28px] border border-black/[0.07] bg-bg shadow-[var(--shadow-ambient-lifted)] transition-all duration-300 ${EASE} xl:block ${
              studioOpen ? "visible translate-y-0 opacity-100" : "invisible -translate-y-1 opacity-0"
            }`}
          >
            <div className="grid grid-cols-[1fr_1.7fr_1fr_1fr_1.15fr] gap-px bg-border-subtle">
              {STUDIO_GROUPS.map((group) => (
                <div key={group.key} className="bg-bg p-5">
                  <div className="flex items-center gap-2.5">
                    <GroupIcon group={group.key} />
                    <p className="m-0 text-[11px] font-semibold uppercase tracking-[0.16em] text-text-secondary">{loc(group.label, lang)}</p>
                  </div>
                  <ul className={`m-0 mt-3 grid list-none gap-0.5 p-0 ${group.tools.length > 3 ? "grid-cols-2 gap-x-2" : ""}`}>
                    {group.tools.map((tool) => {
                      const active = !tool.appOnly && isActive(tool.href);
                      return (
                        <li key={tool.key}>
                          <Link
                            href={tool.href}
                            tabIndex={studioOpen ? 0 : -1}
                            aria-current={active ? "page" : undefined}
                            onClick={() => setStudioOpen(false)}
                            className={`block rounded-xl px-2.5 py-2 transition hover:bg-black/[0.04] ${active ? "bg-black/[0.04]" : ""}`}
                          >
                            <span className="flex flex-wrap items-center gap-1.5 text-[13.5px] font-semibold text-text-primary">
                              {loc(tool.name, lang)}
                              <ToolBadge tool={tool} t={t} />
                            </span>
                            <span className="mt-0.5 block text-[12px] leading-snug text-text-secondary">{loc(tool.blurb, lang)}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}

              {/* Featured: the primary job, always one click away. */}
              <div className="flex flex-col justify-between bg-text-primary p-5 text-bg">
                <div>
                  <p className="m-0 text-[11px] font-semibold uppercase tracking-[0.16em] text-bg/60">{t("nav.featuredEyebrow")}</p>
                  <p className="m-0 mt-3 font-[var(--font-title)] text-lg font-medium leading-snug">{t("nav.featuredTitle")}</p>
                  <p className="m-0 mt-2 text-[12.5px] leading-snug text-bg/70">{t("nav.featuredBody")}</p>
                </div>
                <Link
                  href={MASTERING_DROPZONE}
                  tabIndex={studioOpen ? 0 : -1}
                  onClick={() => {
                    setStudioOpen(false);
                    trackEvent("cta_click", { cta_id: "master_track", location: "header_studio" });
                  }}
                  className="mt-5 inline-flex items-center justify-between gap-2 rounded-full bg-bg py-1.5 pl-4 pr-1.5 text-[12px] font-semibold text-text-primary transition hover:opacity-90"
                >
                  {t("nav.masterTrack")}
                  <span aria-hidden="true" className="flex h-6 w-6 items-center justify-center rounded-full bg-text-primary/10">→</span>
                </Link>
              </div>
            </div>
            <div className="flex items-center justify-between border-t border-border-subtle px-6 py-3 text-[13px]">
              <span className="text-text-secondary">{t("nav.studioIntro")}</span>
              <div className="flex items-center gap-5">
                <Link href="/mastering-loudness-targets" tabIndex={studioOpen ? 0 : -1} onClick={() => setStudioOpen(false)} className="text-text-secondary hover:text-text-primary">
                  {t("nav.loudnessTargets")}
                </Link>
                <Link href="/tools" tabIndex={studioOpen ? 0 : -1} onClick={() => setStudioOpen(false)} className="font-semibold text-text-primary hover:underline">
                  {t("nav.allTools")} →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Full-screen sheet (below lg). Rendered outside the blurred island:
          backdrop-filter would otherwise become the containing block for
          this fixed layer. Always mounted so the close animation plays. */}
      <div
        id={sheetId}
        className={`fixed inset-0 z-40 xl:hidden ${menuOpen ? "pointer-events-auto" : "pointer-events-none"}`}
        aria-hidden={!menuOpen}
        inert={!menuOpen}
      >
        <div className={`absolute inset-0 bg-bg/95 backdrop-blur-2xl transition-opacity duration-500 ${EASE} ${menuOpen ? "opacity-100" : "opacity-0"}`} onClick={closeMenu} />
        <div
          ref={sheetRef}
          className={`relative mx-auto flex h-full max-w-xl flex-col overflow-y-auto overscroll-contain px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-24 transition-all duration-500 ${EASE} sm:px-6 sm:pt-28 ${
            menuOpen ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
          }`}
        >
          {/* Primary job first. */}
          <Link
            href={MASTERING_DROPZONE}
            tabIndex={sheetTab}
            onClick={() => {
              closeMenu();
              trackEvent("cta_click", { cta_id: "master_track", location: "mobile_menu" });
            }}
            className="group flex items-center justify-between gap-4 rounded-3xl bg-text-primary p-5 text-bg"
          >
            <span>
              <span className="block text-[11px] font-semibold uppercase tracking-[0.16em] text-bg/60">{t("nav.featuredEyebrow")}</span>
              <span className="mt-1 block font-[var(--font-title)] text-xl font-medium leading-tight">{t("nav.masterTrack")}</span>
              <span className="mt-1 block text-[13px] leading-snug text-bg/70">{t("nav.featuredBody")}</span>
            </span>
            <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-bg/15 text-lg transition-transform group-active:translate-x-0.5">
              →
            </span>
          </Link>

          {/* Studio accordion */}
          <nav aria-label={t("nav.studio")} className="mt-6">
            <p className="m-0 mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-text-secondary">{t("nav.studio")}</p>
            <ul className="m-0 list-none divide-y divide-black/[0.06] overflow-hidden rounded-3xl border border-black/[0.07] bg-bg p-0">
              {STUDIO_GROUPS.map((group) => {
                const expanded = openGroup === group.key;
                const panelId = `${sheetId}-${group.key}`;
                return (
                  <li key={group.key}>
                    <button
                      type="button"
                      tabIndex={sheetTab}
                      aria-expanded={expanded}
                      aria-controls={panelId}
                      onClick={() => setOpenGroup(expanded ? null : group.key)}
                      className="flex w-full items-center gap-3 px-4 py-3.5 text-left"
                    >
                      <GroupIcon group={group.key} />
                      <span className="flex-1 text-[15px] font-semibold text-text-primary">{loc(group.label, lang)}</span>
                      <span className="text-[12px] text-text-secondary">{group.tools.length}</span>
                      <Chevron open={expanded} className="text-text-secondary" />
                    </button>
                    <div id={panelId} className={`grid transition-[grid-template-rows] duration-300 ${EASE} ${expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                      <ul className="m-0 list-none overflow-hidden p-0">
                        {group.tools.map((tool) => (
                          <li key={tool.key}>
                            <Link
                              href={tool.href}
                              tabIndex={menuOpen && expanded ? 0 : -1}
                              onClick={closeMenu}
                              aria-current={!tool.appOnly && isActive(tool.href) ? "page" : undefined}
                              className="block px-4 py-2.5 pl-[3.75rem] active:bg-black/[0.04] aria-[current=page]:bg-black/[0.04]"
                            >
                              <span className="flex flex-wrap items-center gap-1.5 text-[15px] font-medium text-text-primary">
                                {loc(tool.name, lang)}
                                <ToolBadge tool={tool} t={t} />
                              </span>
                              <span className="mt-0.5 block text-[12.5px] leading-snug text-text-secondary">{loc(tool.blurb, lang)}</span>
                            </Link>
                          </li>
                        ))}
                        <li aria-hidden="true" className="h-2" />
                      </ul>
                    </div>
                  </li>
                );
              })}
            </ul>
            <Link tabIndex={sheetTab} href="/tools" onClick={closeMenu} className="mt-2 inline-flex px-1 py-2 text-[13px] font-semibold text-text-primary">
              {t("nav.allTools")} →
            </Link>
          </nav>

          {/* Page links */}
          <nav aria-label={t("nav.primary")} className="mt-4 grid grid-cols-2 gap-2">
            <Link tabIndex={sheetTab} href="/ai-mastering-online" onClick={closeMenu} className="rounded-xl px-3 py-3 text-sm font-medium">{t("nav.mastering")}</Link>
            {NAV_LINKS.map((link) => {
              const active = isActive(link.href);
              return (
                <Link
                  key={link.key}
                  href={link.href}
                  tabIndex={sheetTab}
                  onClick={closeMenu}
                  aria-current={active ? "page" : undefined}
                  className="flex items-center justify-between rounded-2xl border border-black/[0.07] px-4 py-3.5 text-[15px] font-medium text-text-primary active:bg-black/[0.04] aria-[current=page]:bg-black/[0.045]"
                >
                  {link.label || t(link.key)}
                  <span aria-hidden="true" className="text-text-secondary">→</span>
                </Link>
              );
            })}
          </nav>

          <div className="min-h-8 flex-1" />

          <div className="mt-8 border-t border-black/[0.07] pt-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <Link href={CTA.signin} tabIndex={sheetTab} onClick={closeMenu} className="text-sm font-medium text-text-secondary">
                {t("nav.signin")}
              </Link>
              <LanguageSwitch lang={lang} setLang={setLang} />
            </div>
            <Link
              href={CTA.signup}
              tabIndex={sheetTab}
              onClick={() => {
                trackOpenApp("mobile_menu");
                closeMenu();
              }}
              className={`group flex w-full items-center justify-between rounded-full bg-text-primary py-2 pl-6 pr-2 text-xs font-semibold uppercase tracking-[0.12em] text-bg transition-transform duration-500 ${EASE} active:scale-[0.98]`}
            >
              {t("nav.openApp")}
              <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-full bg-bg/15 text-sm">
                ↗
              </span>
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}
