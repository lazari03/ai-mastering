"use client";

import { useId, useRef, useState } from "react";
import HearTheDifference from "@/components/marketing/HearTheDifference";
import ABMasterPlayer from "@/components/audio/ABMasterPlayer";
import { demoForGenre } from "@/lib/beforeAfterDemos";
import { useLanguage } from "@/lib/i18n";

// TODO: Add cleared, aligned before/after renders at these paths under
// public/demos, then register each pair in beforeAfterDemos.js with its measured
// loudness gap and update the diagnostic copy with the actual render decisions.
const GENRES = [
  { key: "rock", beforeSrc: "/demos/heavy-guitars-before.mp3", afterSrc: "/demos/heavy-guitars-after.mp3" },
  { key: "synthwave", beforeSrc: "/demos/synthwave-before.mp3", afterSrc: "/demos/synthwave-after.mp3" },
  { key: "acoustic", beforeSrc: "/demos/vocals-acoustic-before.mp3", afterSrc: "/demos/vocals-acoustic-after.mp3" },
];

export default function GenreAudioShowcase() {
  const { t } = useLanguage();
  const id = useId();
  const tabs = useRef([]);
  const [active, setActive] = useState(0);
  const genre = GENRES[active];
  const demo = demoForGenre(genre.key);

  function moveTab(event, index) {
    let next;
    switch (event.key) {
      case "ArrowLeft": next = (index + GENRES.length - 1) % GENRES.length; break;
      case "ArrowRight": next = (index + 1) % GENRES.length; break;
      case "Home": next = 0; break;
      case "End": next = GENRES.length - 1; break;
      default: return;
    }
    event.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
  }

  return (
    <section aria-labelledby={`${id}-title`} className="mt-8 rounded-[1.75rem] border border-border-subtle bg-black/[0.035] p-4 sm:p-6">
      <h2 id={`${id}-title`} className="m-0 font-[var(--font-title)] text-xl font-semibold tracking-tight text-text-primary">
        {t("audioShowcase.title")}
      </h2>
      <div role="tablist" aria-labelledby={`${id}-title`} className="mt-4 grid gap-1.5 sm:grid-cols-3">
        {GENRES.map(({ key }, index) => (
          <button
            key={key}
            ref={(node) => { tabs.current[index] = node; }}
            id={`${id}-tab-${key}`}
            type="button"
            role="tab"
            aria-selected={active === index}
            aria-controls={`${id}-panel-${key}`}
            tabIndex={active === index ? 0 : -1}
            onClick={() => setActive(index)}
            onKeyDown={(event) => moveTab(event, index)}
            className="min-h-10 rounded-xl border border-border-subtle px-3 py-2 text-left text-sm font-semibold text-text-secondary hover:text-text-primary aria-selected:border-text-primary aria-selected:bg-text-primary aria-selected:text-bg sm:text-center"
          >
            {t(`audioShowcase.${key}.label`)}
          </button>
        ))}
      </div>

      {GENRES.map(({ key }, index) => (
        <div
          key={key}
          id={`${id}-panel-${key}`}
          role="tabpanel"
          aria-labelledby={`${id}-tab-${key}`}
          hidden={active !== index}
          tabIndex={0}
          className="mt-4 rounded-xl border border-border-subtle bg-bg p-4"
        >
          {active === index ? (
            <>
              <p className="m-0 text-sm text-text-primary">{t(`audioShowcase.${key}.diagnostic`)}</p>
              {demo ? (
                <div className="mt-3">
                  <ABMasterPlayer
                    beforeSrc={demo.beforeSrc || genre.beforeSrc}
                    afterSrc={demo.afterSrc || genre.afterSrc}
                    beforeGainDb={0}
                    afterGainDb={-demo.loudnessGapDb}
                    defaultLevelMatch
                    levelMatchNote={t("hearIt.matchedNote")}
                    beforeLabel={t("result.before")}
                    afterLabel={t("result.after")}
                    preparingLabel={t("result.preparingAb")}
                  />
                </div>
              ) : (
                <p className="mb-0 mt-2 text-sm text-text-secondary">
                  {t("audioShowcase.pending")}{" "}
                  <a href="#hear-it" className="font-semibold text-text-primary underline underline-offset-4 hover:text-accent">
                    {t("audioShowcase.listen")}
                  </a>
                </p>
              )}
            </>
          ) : null}
        </div>
      ))}
      <HearTheDifference />
    </section>
  );
}
