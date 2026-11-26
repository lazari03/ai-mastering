"use client";

import SectionHeading from "@/components/marketing/SectionHeading";
import { useLanguage } from "@/lib/i18n";

const SPOTLIGHTS = ["stems", "reference", "compare"];
const TECHNICAL_FEATURES = ["profiles", "codec", "chains"];
const LEVELS = {
  stems: [18, 29, 52, 35, 66, 78, 51, 80, 57, 37, 70, 53, 72, 36, 45, 29, 19, 32, 38, 17],
  compare: [17, 31, 48, 25, 63, 51, 64, 82, 56, 64, 82, 47, 40, 78, 42, 32, 52, 33, 24, 18],
};

function SpotlightVisual({ feature, t }) {
  return (
    <div aria-hidden="true" className="mb-5 flex h-32 flex-col justify-between rounded-2xl border border-dark-border-subtle bg-dark-bg p-4 text-dark-text-secondary">
      <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-wider">
        <span>{t(`release.${feature}.visualLeft`)}</span>
        <span className="text-dark-text-primary">{t(`release.${feature}.visualRight`)}</span>
      </div>
      {feature === "reference" ? (
        <svg viewBox="0 0 260 60" preserveAspectRatio="none" className="h-16 w-full" fill="none">
          <path d="M0 16H260M0 32H260M0 48H260" stroke="currentColor" opacity=".22" />
          <path d="M0 44C24 47 30 20 59 20S94 37 122 32 156 14 182 21 209 41 260 29" stroke="currentColor" strokeDasharray="5 5" strokeWidth="1.5" />
          <path d="M0 50C23 48 39 25 67 25S99 37 125 30 158 17 183 23 220 34 260 26" stroke="#a79dff" strokeWidth="2" />
        </svg>
      ) : (
        <div className="flex h-16 items-center gap-1">
          {LEVELS[feature].map((level, index) => (
            <span
              key={index}
              className={`flex-1 rounded-full ${index < 10 ? "bg-dark-text-primary/45" : "bg-[#a79dff]"}`}
              style={{ height: `${level}%` }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function ReleaseFeatures() {
  const { t } = useLanguage();
  return (
    <section id="features" className="reveal mt-24 scroll-mt-28 pt-4">
      <SectionHeading title={t("features.title")} />
      <div className="mt-8 grid gap-3 md:grid-cols-3">
        {SPOTLIGHTS.map((feature) => (
          <article key={feature} className="bezel min-w-0">
            <div className="bezel-core h-full p-5 sm:p-6">
              <SpotlightVisual feature={feature} t={t} />
              <h3 className="m-0 font-[var(--font-title)] text-2xl font-semibold leading-tight tracking-tight text-text-primary">
                {t(`release.${feature}.title`)}
              </h3>
              <p className="mb-0 mt-2.5 text-sm leading-relaxed text-text-secondary">{t(`release.${feature}.body`)}</p>
            </div>
          </article>
        ))}
      </div>
      <div className="mt-8 border-t border-border-subtle pt-5">
        <h3 className="m-0 text-sm font-semibold text-text-primary">{t("release.technical")}</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {TECHNICAL_FEATURES.map((feature) => (
            <article key={feature} className="rounded-xl border border-border-subtle p-4">
              <h4 className="m-0 text-sm font-semibold text-text-primary">{t(`release.${feature}.title`)}</h4>
              <p className="mb-0 mt-1.5 text-sm leading-relaxed text-text-secondary">{t(`release.${feature}.body`)}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
