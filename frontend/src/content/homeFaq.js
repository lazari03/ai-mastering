// Homepage FAQ, English. One source for both the visible FAQ (lib/i18n.js
// faq.q1..a8 "en") and the FAQPage structured data (app/page.js) — those
// were two hand-kept copies and had already drifted apart. Product facts are
// interpolated from lib/product.js / lib/pricing.js, never typed in.
import { PRODUCT, SUPPORTED_FORMATS_TEXT, PLANS, SINGLE_MASTER, STEM_SEPARATION } from "@/lib/product";

export const HOME_FAQ = [
  {
    q: "What file formats are supported?",
    a: `${SUPPORTED_FORMATS_TEXT} are accepted on upload (up to ${PRODUCT.maxUploadMb} MB) and decoded automatically before processing. Final export is WAV or MP3.`,
  },
  {
    q: "What's the difference between Standard and Professional?",
    a: `Both run the same analysis, the same correction decisions and the same delivery checks, so a Standard master is never a cut-down one. Professional adds finer low-end control and a measured refinement pass: when peak processing is active, it compares a gentler render for transient retention, dynamics and limiter load. It keeps that version only when verification passes and tonal correction and loudness stay within comparison tolerances. When compression is needed, sub and kick/bass have their own bands. Already-balanced tracks may still match. Standard is what your ${PRODUCT.freeMasters} free master${PRODUCT.freeMasters === 1 ? "" : "s"} and the ${PLANS.indie.label} plan use; Professional comes with ${PLANS.studio.label} and ${PLANS.pro.label}.`,
  },
  {
    q: "Can I keep an artist's sound consistent across releases?",
    a: "Yes — save an Artist Profile: the genre, style, objective and direction (warm, punchy, open…) that define their sound. Every new track is still analyzed and corrected on its own terms, then leaned toward that character, so releases sound related without copying one track's EQ onto another. Studios that need an exact processing chain can import one as JSON — that runs as a manual chain, exactly as written rather than adapted per track, but held to the same peak, limiter and quality-check limits, and it won't deliver a file that fails them. Profiles are private to your account.",
  },
  {
    q: "Why does my mono source sound mono after mastering?",
    a: "If the uploaded file itself is mono (or near-mono), the output is mathematically mono too — mastering doesn't fabricate stereo information that was never there. The app detects and flags this so it's never a surprise.",
  },
  {
    q: "Is stem separation available?",
    a: `Yes — stem-aware mastering separates the vocal from the accompaniment so each can be rebalanced before the final master. ${PLANS.pro.label} includes ${PRODUCT.stems.includedPerMonth} a month; on any plan you can buy a separation add-on for ${STEM_SEPARATION.price}. An available master allowance or ${SINGLE_MASTER.price} Single Master credit is also required.`,
  },
  {
    q: "Can I hear how it'll sound on Spotify or Instagram before downloading?",
    a: "Yes — Codec Preview runs a real MP3/AAC/Opus encode-decode round-trip on your mastered file and reports the true-peak, loudness, and high-frequency changes it caused.",
  },
  {
    q: "Is my music private?",
    a: `Your uploads and masters are only reachable from your own signed-in account, or through a share link you create and can revoke. Audio files are permanently deleted ${PRODUCT.retentionHours} hours after you create them, and Artist Profiles are private to your account.`,
  },
  {
    q: "What's actually free?",
    a: `Try a free ${PRODUCT.previewSeconds}-second gain-matched preview without an account (rate limits apply), or use the free LUFS meter and chord, key and BPM tools. A free account includes a one-time trial of ${PRODUCT.freeMasters} full-length WAV master with no credit card required. After that, single masters are ${SINGLE_MASTER.price} each, or subscribe: ${PLANS.indie.label} (${PLANS.indie.price}${PLANS.indie.period}), ${PLANS.studio.label} (${PLANS.studio.price}${PLANS.studio.period}) or ${PLANS.pro.label} (${PLANS.pro.price}${PLANS.pro.period}).`,
  },
];
