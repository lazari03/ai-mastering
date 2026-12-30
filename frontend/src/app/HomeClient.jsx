"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";

import SiteHeader from "@/components/marketing/SiteHeader";
import ScrollReveal from "@/components/marketing/ScrollReveal";
import Footer from "@/components/Footer";
import { POSTS } from "@/content/posts";
import { useLanguage } from "@/lib/i18n";
import { useAuthStore } from "@/store/authStore";
import { PLANS, PLAN_ORDER, BILLING_PERIODS, planPricing, localized } from "@/lib/pricing";
import { IconCheck } from "@/components/app/icons";
import { CTA, MASTERING_DROPZONE, planSignupHref } from "@/lib/internalLinks";
import HearTheDifference from "@/components/marketing/HearTheDifference";
import ReleaseFeatures from "@/components/marketing/ReleaseFeatures";
import GenreShowcase from "@/components/marketing/GenreShowcase";
import SectionHeading from "@/components/marketing/SectionHeading";
import HeroQuickTry from "@/components/marketing/HeroQuickTry";
import ServiceProviderDisclosure from "@/components/marketing/ServiceProviderDisclosure";
import OneTimeOffers from "@/components/marketing/OneTimeOffers";
import Testimonials from "@/components/marketing/Testimonials";
import MasteringDecisions from "@/components/audio/MasteringDecisions";
import { summarizeDecisions } from "@/lib/masteringDecisions";
import { DEMO_MASTER } from "@/content/demoMaster";
import { STUDIO_GROUPS, loc } from "@/lib/studio";
import { trackEvent } from "@/lib/analytics";
import EmailLink from "@/components/site/EmailLink";

// extra carries whatever is worth segmenting a CTA click by — for the
// pricing grid that's the billing period and the exact checkout item, so
// "which plan did people click" and "did the annual toggle change what
// they picked" are answerable without a second event type.
function handleCtaClick(ctaId, location, extra = {}) {
  trackEvent("cta_click", { cta_id: ctaId, location, ...extra });
}

// Fires pricing_view once the homepage's #pricing section actually enters
// view, not just on page load — most visitors never scroll that far, so a
// mount-time fire would wildly overcount "viewed pricing" against the
// in-app Plans tab's (real) mount-time fire.
function usePricingSectionView(ref) {
  const fired = useRef(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !fired.current) {
          fired.current = true;
          trackEvent("pricing_view", { source: "homepage" });
          observer.disconnect();
        }
      },
      { threshold: 0.3 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
}

const PAID_PLAN_KEYS = PLAN_ORDER.filter((key) => key !== "free");
const STEP_KEYS = ["s1", "s2", "s3", "s4", "s5"];
const FAQ_KEYS = ["q1", "q2", "q3", "q4", "q5", "q6", "q7", "q8"];

// Gallery images double as entry points into the blog posts —
// keeps the SEO benefit (real indexable articles) attached to the same
// visual the user already clicks on. Only posts with a gallery caption
// (captionKey in i18n.js) appear here; later posts live on /blog only, so
// adding a post never breaks the three-image gallery layout.
const GALLERY = POSTS.filter((post) => post.captionKey).map((post) => ({
  src: post.image.replace("w=1200", "w=800"),
  captionKey: post.captionKey,
  slug: post.slug,
}));

// Plain, always-visible Q&A rather than an accordion — every question's
// answer is short enough (see i18n.js's faq.* copy) that hiding it behind
// a click costs a real tap/click for no real space saved, and an
// always-open list reads as content, not as a hidden-until-clicked
// interaction pattern.
function FaqItem({ t, qKey }) {
  const aKey = qKey.replace("q", "a");
  return (
    <div className="break-inside-avoid border-b border-black/[0.07] py-6">
      <p className="text-[17px] font-semibold leading-snug tracking-[-0.01em] text-text-primary">{t(`faq.${qKey}`)}</p>
      <p className="mt-2.5 text-[15px] leading-[1.6] text-text-secondary" style={{ textWrap: "pretty" }}>
        {t(`faq.${aKey}`)}
      </p>
    </div>
  );
}

// Counts for the hero strip, from the same real decisions the
// "how it listens" section renders.
const DEMO_COUNTS = summarizeDecisions(DEMO_MASTER)?.counts || { corrections: 0, untouched: 0 };

export default function HomeClient() {
  const { t, lang } = useLanguage();
  const router = useRouter();
  const { user, loading } = useAuthStore();
  // Signed in, the homepage IS the dashboard. Anonymous Firebase users
  // (the free tools sign visitors in anonymously) are still visitors and
  // see the landing page. A section link (/#faq, /#contact, /#pricing) is
  // a request to read this page, so it is honoured for signed-in users
  // too: those sections exist only here. The page stays server-rendered
  // for crawlers and signed-out visitors; layout.js's SIGNED_IN_HOME_GATE
  // keeps it hidden for a returning signed-in user until this decides.
  const signedIn = !loading && Boolean(user) && !user.isAnonymous;
  useEffect(() => {
    if (loading) return;
    if (signedIn && !window.location.hash) {
      router.replace("/app");
      return;
    }
    document.documentElement.removeAttribute("data-auth-pending");
  }, [loading, signedIn, router]);
  // Leaving this page (the redirect included) must never carry the gate
  // into the next one: <html> survives client-side navigation.
  useEffect(() => () => document.documentElement.removeAttribute("data-auth-pending"), []);
  const pricingSectionRef = useRef(null);
  usePricingSectionView(pricingSectionRef);
  const [billing, setBilling] = useState("monthly");

  return (
    <>
    <ScrollReveal />
    <main id="main" className="mx-auto w-full max-w-[1280px] px-4 pb-32 pt-4 sm:px-6">
      <SiteHeader />

      {/* Editorial Split: the type block owns the left, the real product
          owns the right. The dark band is the page's one high-contrast
          zone — a radial wash rather than a flat fill, so the corners
          fall off and the panel has something to sit in. The product
          visualization stays on the light tokens and floats on the band
          as a panel, rather than teaching every meter and track colour
          (several are hardcoded bg-black/NN overlays, not tokens) to
          invert for a dark backdrop. */}
      <section id="demo" className="reveal relative -mx-4 scroll-mt-28 px-4 pb-10 pt-8 sm:-mx-6 sm:px-6 sm:pb-14 sm:pt-16">
        {/* The band starts far above this section's own top edge so it
            runs up behind the floating nav island to the top of the
            page. A cream strip holding the nav, with the black starting
            underneath it, reads as two mismatched pieces rather than one
            hero. Over-extending upward is safe: above <main> is the top
            of the page, so the excess is simply off-screen.

            It ends on a hard edge — no gradient fade. The fade was doing
            the job the overlapping panel below already does better, and
            a soft dissolve into cream looked like a rendering artifact
            rather than an edge anyone chose. */}
        <div className="absolute -top-[420px] bottom-0 left-1/2 -z-10 w-screen -translate-x-1/2 bg-dark-bg" aria-hidden="true" />
        <div
          className="pointer-events-none absolute -top-[420px] bottom-0 left-1/2 -z-10 w-screen -translate-x-1/2"
          aria-hidden="true"
          style={{
            background:
              "radial-gradient(1000px 620px at 66% 38%, rgba(130,117,255,0.18), transparent 66%), radial-gradient(760px 460px at 10% 92%, rgba(255,255,255,0.055), transparent 70%)",
          }}
        />

        <div className="relative mx-auto grid max-w-[1280px] grid-cols-1 gap-x-20 gap-y-7 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1fr)] lg:items-center [&>*]:min-w-0">
          <div className="lg:col-start-1 lg:row-start-1">
            <p className="eyebrow m-0 w-fit rounded-full border border-dark-border-subtle px-3 py-2 text-dark-text-secondary">{t("hero.eyebrow")}</p>

            {/* Capped at 4.25rem, not the 5.75rem the type scale would
                happily allow: above that this headline wraps to five
                lines at 1440×900 and pushes the primary CTA below the
                fold. A hero that looks impressive and buries its own
                call to action is a worse hero. */}
            <h1
              className="m-0 mt-5 font-[var(--font-title)] text-[clamp(2.25rem,5vw,4.25rem)] sm:mt-7 font-semibold leading-[0.98] tracking-[-0.035em] text-dark-text-primary"
              style={{ textWrap: "balance" }}
            >
              {t("hero.title")}
            </h1>

            <p className="mt-5 max-w-[50ch] text-[15px] leading-[1.55] text-dark-text-secondary sm:mt-7 sm:text-[17px] sm:leading-[1.6]" style={{ textWrap: "pretty" }}>
              {t("hero.body")}
            </p>
          </div>

          {/* Upload, or try the sample — no account needed. */}
          <div className="lg:col-start-2 lg:row-start-1">
            <HeroQuickTry />
          </div>
        </div>
      </section>

      <section className="my-8 flex flex-col gap-5 rounded-3xl border border-black/10 bg-black/[0.025] p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div>
          <p className="eyebrow m-0">Auralith Forge × ChatGPT</p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
            {lang === "sq" ? "Nis masterizimin nga ChatGPT" : "Start your next master in ChatGPT"}
          </h2>
          <p className="mt-2 text-sm text-text-secondary">
            {lang === "sq" ? "Bashkëngjit skedarin audio në ChatGPT. Masterizimi kërkon një plan me pagesë ose kredit të blerë." : "Attach your audio in ChatGPT and check progress in the same conversation. Mastering requires a paid plan or purchased credit."}
          </p>
        </div>
        <Link href="/chatgpt" className="shrink-0 self-start rounded-full bg-black px-6 py-3 text-sm font-semibold text-white sm:self-center">
          {lang === "sq" ? "Si ta lidhësh" : "See how to connect"} →
        </Link>
      </section>

      <HearTheDifference />
      {/* Publish only approved customer quotes, alongside the audio evidence. */}
      <Testimonials />

      <section id="how-it-listens" className="reveal mt-24 scroll-mt-28">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16 [&>*]:min-w-0">
          <div>
            <p className="eyebrow m-0">{t("listens.eyebrow")}</p>
            <h2 className="mt-4 font-[var(--font-title)] text-[32px] font-semibold leading-[1.05] tracking-[-0.03em] text-text-primary sm:text-[44px]" style={{ textWrap: "balance" }}>
              {t("listens.title")}
            </h2>
            <p className="mt-5 max-w-[46ch] text-[16px] leading-[1.7] text-text-secondary">{t("listens.body", { c: DEMO_COUNTS.corrections, u: DEMO_COUNTS.untouched })}</p>
            <ol className="m-0 mt-8 flex list-none flex-col gap-4 p-0">
              {["analyze", "master", "verify"].map((k, i) => (
                <li key={k} className="flex gap-4">
                  <span className="font-mono text-[12px] text-text-secondary">{String(i + 1).padStart(2, "0")}</span>
                  <div>
                    <h3 className="m-0 text-[16px] font-semibold text-text-primary">{t(`listens.${k}.title`)}</h3>
                    <p className="m-0 mt-1 text-[14px] leading-[1.6] text-text-secondary">{t(`listens.${k}.body`)}</p>
                  </div>
                </li>
              ))}
            </ol>
            <p className="mt-8 text-[13px] text-text-secondary">{t("listens.note")}</p>
          </div>
          <MasteringDecisions result={DEMO_MASTER} source="homepage_demo" />
        </div>
      </section>

      <ReleaseFeatures />

      {/* Full-bleed background tint, not a bordered "card" — a real zone
          change reads as separation at a glance, where the hairline
          border-t elsewhere is easy to miss entirely. Breaks out of
          <main>'s max-w-[1280px] via the classic 100vw + translate-x
          trick; valid here specifically because every section is
          horizontally centered in the viewport (main is mx-auto). */}
      <section className="reveal relative mt-24 pb-[4.5rem] pt-[4.5rem]">
        <div className="absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 bg-black/[0.035]" aria-hidden="true" />
        <SectionHeading eyebrow={t("gallery.eyebrow")} title={t("gallery.title")} />
        <div className="mt-10 grid gap-4 sm:grid-cols-3">
          {GALLERY.map((img) => (
            <Link key={img.slug} href={`/blog/${img.slug}`} className="group relative block">
              {/* The image is a seated core, not a bare rectangle — same
                  tray construction as the panels elsewhere. */}
              <div className="bezel !p-1.5">
                <div className="relative h-64 w-full overflow-hidden rounded-[calc(2rem-0.375rem)]">
                  <Image
                    src={img.src}
                    alt={t(img.captionKey)}
                    fill
                    sizes="(max-width: 640px) 100vw, 33vw"
                    loading="lazy"
                    className="object-cover transition-transform duration-[900ms] ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-[1.06]"
                  />
                </div>
              </div>
              <p className="mt-5 text-[15px] font-medium leading-snug text-text-primary">{t(img.captionKey)}</p>
              <span className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-text-secondary transition-colors group-hover:text-accent">
                Read the guide
                <span
                  aria-hidden="true"
                  className="transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:translate-x-1"
                >
                  →
                </span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section id="how-to" className="reveal reveal-delay-2 relative mt-24 scroll-mt-28 pb-[4.5rem] pt-[4.5rem]">
        <div className="absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 bg-black/[0.035]" aria-hidden="true" />
        <SectionHeading eyebrow={t("howTo.eyebrow")} title={t("howTo.title")} subtitle={t("howTo.subtitle")} />

        {/* Signal-chain layout — a thin connecting rule behind the steps,
            a pipeline rather than a disconnected checklist. */}
        <div className="relative mt-10 grid grid-cols-2 gap-x-5 gap-y-10 sm:grid-cols-3 lg:grid-cols-5">
          <div className="pointer-events-none absolute inset-x-0 top-[21px] hidden h-px bg-black/[0.09] lg:block" aria-hidden="true" />
          {STEP_KEYS.map((k, idx) => (
            <div key={k} className="relative">
              <div
                className="relative flex h-11 w-11 items-center justify-center rounded-full bg-bg font-mono text-[13px] font-semibold text-text-primary shadow-[0_1px_2px_rgba(36,32,26,0.05),0_8px_20px_-8px_rgba(36,32,26,0.18)] ring-1 ring-inset ring-black/[0.06]"
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {idx + 1}
              </div>
              <h3 className="m-0 mt-5 text-[15px] font-semibold leading-snug text-text-primary">{t(`howTo.${k}.title`)}</h3>
              <p className="mt-2 text-[13px] leading-[1.55] text-text-secondary" style={{ textWrap: "pretty" }}>
                {t(`howTo.${k}.body`)}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Auralith Studio — every real tool, grouped by what the musician is
          doing, with descriptive anchors (also the clearest map of the
          site's hierarchy for search engines). From lib/studio.js. */}
      <section id="studio" className="reveal mt-24 scroll-mt-28">
        <SectionHeading eyebrow={t("studioHome.eyebrow")} title={t("studioHome.title")} subtitle={t("studioHome.body")} />
        <div className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {STUDIO_GROUPS.map((group) => (
            <div key={group.key}>
              <h3 className="m-0 text-[11px] font-semibold uppercase tracking-[0.16em] text-text-secondary">{loc(group.label, lang)}</h3>
              <ul className="m-0 mt-4 flex list-none flex-col gap-3 p-0">
                {group.tools.map((tool) => (
                  <li key={tool.key}>
                    <Link href={tool.href} className="group block rounded-xl border border-border-subtle bg-white/55 p-4 transition hover:border-text-primary/30 hover:bg-white">
                      <span className="flex items-center justify-between gap-2 text-[15px] font-semibold text-text-primary">
                        {loc(tool.name, lang)}
                        {tool.appOnly ? <span className="shrink-0 rounded-full border border-border-subtle px-2 py-0.5 text-[10px] font-medium text-text-secondary">{t("nav.appOnly")}</span> : null}
                      </span>
                      <span className="mt-1 block text-[13px] leading-snug text-text-secondary">{loc(tool.blurb, lang)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <GenreShowcase />

      <section id="pricing" ref={pricingSectionRef} className="reveal mt-24 scroll-mt-28 pt-4">
        <SectionHeading title={t("pricing.eyebrow")} subtitle={t("pricing.subtitle")} />

        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          <article className="bezel">
            <div className="bezel-core flex h-full flex-col p-5 sm:p-6">
              <h3 className="m-0 text-xl font-semibold text-text-primary">{t("pricing.previewTitle")}</h3>
              <p className="mt-2 text-sm leading-relaxed text-text-secondary">{t("pricing.previewBody")}</p>
              <Link href={MASTERING_DROPZONE} className="btn-secondary btn-sm mt-auto self-start"
                onClick={() => handleCtaClick("pricing_preview_cta", "homepage_pricing")}>
                {t("pricing.previewCta")}
              </Link>
            </div>
          </article>
          <article className="bezel">
            <div className="bezel-core flex h-full flex-col p-5 sm:p-6">
              <h3 className="m-0 text-xl font-semibold text-text-primary">{t("pricing.trialTitle")}</h3>
              <p className="mt-2 text-sm leading-relaxed text-text-secondary">{t("pricing.trialBody")}</p>
              <Link href={planSignupHref("free")} className="btn-primary btn-sm mt-auto self-start"
                onClick={() => handleCtaClick("pricing_free_cta", "homepage_pricing")}>
                {t("pricing.freeCta")}
              </Link>
            </div>
          </article>
        </div>

        <OneTimeOffers source="homepage_pricing" />

        <h3 className="mb-0 mt-10 text-xl font-semibold text-text-primary">{t("pricing.subscriptions")}</h3>

        <div className="mt-3 flex flex-wrap items-center gap-4">
          <fieldset className="m-0 inline-flex rounded-full border-0 bg-black/[0.055] p-1">
            <legend className="sr-only">{t("pricing.billingLabel")}</legend>
            {BILLING_PERIODS.map((period) => (
              <label key={period} className="cursor-pointer">
                <input
                  type="radio"
                  name="homepage-billing"
                  value={period}
                  checked={billing === period}
                  onChange={() => setBilling(period)}
                  className="peer sr-only"
                />
                <span className="block rounded-full px-5 py-2 text-[13px] font-semibold text-text-secondary peer-checked:bg-bg peer-checked:text-text-primary peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-accent">
                  {t(`pricing.billing.${period}`)}
                </span>
              </label>
            ))}
          </fieldset>
          <span className="text-[13px] text-text-secondary">{t("pricing.annualSaving")}</span>
        </div>

        {/* Each plan is its own seated panel rather than four cells
            sharing one hairline table. Fixed-height header and blurb
            blocks mean the feature lists all start at the same Y across
            columns, and the CTA is pinned to the bottom (mt-auto) so the
            buttons form one clean line no matter how many features a
            plan lists. */}
        <div className="mt-8 grid gap-3 md:grid-cols-3">
          {PAID_PLAN_KEYS.map((key) => {
            const plan = PLANS[key];
            const isFeatured = key === "studio";
            const pricingFor = planPricing(plan, billing);
            return (
              <div key={key} className={`bezel ${isFeatured ? "bg-text-primary/[0.08]" : ""}`}>
                <div className="bezel-core relative flex h-full flex-col p-7 sm:p-8">
                  {isFeatured ? (
                    <span className="absolute right-6 top-7 rounded-full bg-text-primary px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-bg">
                      {t("pricing.badge")}
                    </span>
                  ) : null}

                  <p className="m-0 text-[10px] font-semibold uppercase tracking-[0.2em] text-text-secondary">{plan.label}</p>

                  <div className="mt-5 flex h-[52px] items-baseline gap-2">
                    <span
                      className="font-[var(--font-title)] text-[42px] font-semibold leading-none tracking-[-0.04em] text-text-primary"
                      style={{ fontVariantNumeric: "tabular-nums" }}
                    >
                      {pricingFor.price}
                    </span>
                    {pricingFor.period ? <span className="text-sm text-text-secondary">{pricingFor.period}</span> : null}
                  </div>

                  {/* Fixed height whether or not a per-month line exists,
                      so the blurb and feature list below stay on the same
                      baseline across the three columns — and so nothing
                      shifts vertically when the billing toggle flips. */}
                  <p className="m-0 h-[18px] text-[12px] text-text-secondary">
                    {pricingFor.perMonth ? t("pricing.perMonthEquivalent").replace("{price}", pricingFor.perMonth) : ""}
                  </p>

                  <p className="mt-3 h-[44px] text-[14px] leading-[1.5] text-text-secondary">{localized(plan.blurb, lang)}</p>

                  <ul className="mt-6 flex flex-col gap-3">
                    {plan.features.map((feature) => (
                      <li key={feature.en} className="flex items-start gap-3 text-[14px] leading-[1.45] text-text-primary">
                        <span className="mt-[3px] flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
                          <IconCheck />
                        </span>
                        {localized(feature, lang)}
                      </li>
                    ))}
                  </ul>

                  <div className="mt-auto pt-8">
                    <Link
                      href={planSignupHref(key, billing)}
                      onClick={() =>
                        handleCtaClick(`pricing_${key}_cta`, "homepage_pricing", {
                          billing,
                          item: pricingFor.item,
                        })
                      }
                      className={`group flex items-center justify-between rounded-full py-2 pl-6 pr-2 text-sm font-semibold transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.98] ${
                        isFeatured ? "bg-text-primary text-bg" : "bg-black/[0.055] text-text-primary"
                      }`}
                    >
                      {t("pricing.subCta")}
                      <span
                        aria-hidden="true"
                        className={`flex h-9 w-9 items-center justify-center rounded-full text-sm transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:translate-x-0.5 group-hover:-translate-y-px ${
                          isFeatured ? "bg-bg/15" : "bg-black/[0.06]"
                        }`}
                      >
                        ↗
                      </span>
                    </Link>
                    <p className="mt-3 text-center text-[11px] text-text-secondary">{t("pricing.subReassurance")}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <Link
          href="/ai-mastering-online"
          className="group mt-8 inline-flex items-center gap-2 text-sm font-medium text-text-primary transition-colors hover:text-accent"
        >
          {t("pricing.compareLink")}
          <span aria-hidden="true" className="transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:translate-x-1">
            →
          </span>
        </Link>
      </section>

      <section id="faq" className="reveal mt-24 scroll-mt-28">
        <SectionHeading eyebrow={t("faq.eyebrow")} title={t("faq.title")} />
        <div className="mt-10 columns-1 sm:columns-2 sm:gap-14">
          {FAQ_KEYS.slice(0, 3).map((k) => (
            <FaqItem key={k} t={t} qKey={k} />
          ))}
        </div>
        <Link href="/faq" className="mt-6 inline-block font-semibold underline underline-offset-4">{lang === "sq" ? "Të gjitha pyetjet" : "View all questions"} →</Link>
      </section>

      {/* Closes the visible/white rhythm on a visible band (faq above is
          the last white section) instead of ending on two whites in a
          row — same full-bleed tint technique as Gallery/How-to/Genre
          Showcase. */}
      <section id="contact" className="reveal relative mt-24 scroll-mt-28 pb-[4.5rem] pt-[4.5rem]">
        <div className="absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 bg-black/[0.035]" aria-hidden="true" />
        <SectionHeading eyebrow={t("contact.eyebrow")} title={t("contact.title")} subtitle={t("contact.body")} />
        <p className="mt-8 text-[15px] text-text-primary">
          {t("contact.emailLabel")}:{" "}
          <EmailLink className="text-text-primary underline decoration-black/20 underline-offset-[5px] transition-colors hover:text-accent hover:decoration-accent/40" />
        </p>
        <Link href="/contact" className="mt-4 inline-block font-semibold underline underline-offset-4">{t("nav.contact")} →</Link>
      </section>

      {/* Service-provider disclosure (delivery, checkout, photo licensing).
          Kept, but at the very end: mid-page it sat where a visitor expects
          customer logos, which it explicitly is not. */}
      <ServiceProviderDisclosure />

    </main>
    <Footer />
    </>
  );
}
