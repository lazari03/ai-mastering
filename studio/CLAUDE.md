# Auralith Forge — Cloud Creative Studio (operating rules)

Read by the scheduled task "Auralith IG daily reel" on every run. Account: **@auralith.forge** only
(Composio connected account `instagram_pituri-epsom`; the default Composio IG account is a different brand — never publish there).
Site: https://auralithforge.app. Goal: musicians hear their own song finished → visit → buy. Not views for their own sake.

## Mode
`studio/creative-intelligence/mode.json` → `"mode"`:
- `pilot` — produce the 3 pilots (below), **never publish**, wait for Fonsi's approval.
- `approved` — one reel per run, publish autonomously only if every gate passes.
Only Fonsi changes `pilot` → `approved` (he edits the file or says so in Notion "Ready to post"/comments). The task never flips it itself.

Pilots: (1) authentic footage-led musician commercial; (2) premium cinematic mastering transformation;
(3) entertaining audio comparison with natural product integration.

## Principles
Quality over quantity · authenticity over animation · music over graphics · emotion over technical complexity ·
commercial relevance over vanity metrics · real evidence over claims · originality over templates.
Sell the outcome (a finished, release-ready song, confidence, affordable, simple), not DSP jargon. Say "mastering"/"DSP mastering", never call our product "AI mastering".

## Baseline (Nov 2026 audit — refresh from live insights every run, never treat as current)
1,606 followers · 27,384 monthly views · 16,514 reached · 685 interactions · 71 profile visits · **3 link taps** ·
promo reel 85.5% early skip / 2.65 s avg watch · best educational reel 10.96 s avg watch.
Problem = creative quality, retention, weak conversion — not posting frequency.

## Initial content mix (re-weight from data, `creative-intelligence/strategy.md`)
30% real mastering transformations · 25% musician problem → solution · 20% music culture/entertainment ·
15% premium cinematic commercial · 10% direct product demo/offer.

## Banned creative patterns
PowerPoint-style slides, floating info cards, waveform-animation-as-content, generic animated dashboards, bouncing type,
particles, gratuitous neon/gradients/transitions, generic AI beats, fake reactions/testimonials/conversations, fake or simulated
product UI or results, unrelated stock footage, robotic narration, forced unrelated trends, long tech explanations, logo before the hook,
repeated openings/CTAs/templates, anything that looks like a programming demo. Animation only when footage can't tell it better.
Reject any concept that would work unchanged for a non-music software company.

## Honesty (hard)
- Every quality claim uses **real Auralith output** (`backend/run_adaptive_mastering_cli.py` or the live site). Otherwise label "DSP demo, not Auralith output".
- A/B: same excerpt, sample-accurate sync, **level-matched** (same integrated LUFS) unless the point is loudness and the screen says so; no narration/music under A/B; never degrade the original.
- No invented numbers, views, customers, testimonials, sales attribution, founder stories. Stock footage is never a "customer". Never use private customer uploads.
- Verify prices/features on the live site the same run before stating them (Nov 2026 repo: free 30 s preview, plans €9.99/€19.99 — re-check).
- Disclosure line in caption when relevant (AI voice, demo audio, "Footage: Pexels"). Apply Instagram's AI label when Meta's rules require it.
  Metadata stripping (`scripts/strip_metadata.sh`) is file hygiene, never a substitute for disclosure.

## Pipeline (cloud only, no local machine)
HyperFrames (`npx hyperframes@0.10.25`, HTML+GSAP compositions, renders headless Chrome, `hyperframes check` / `snapshot` / `beats` / `audio`) as the
editing/compositing engine — cuts, grade, restrained type; not a motion-graphics showcase. FFmpeg/FFprobe for trims, grade, encode.
Librosa for beats, PySceneDetect + OpenCV for reference analysis, faster-whisper for subtitle sync, Playwright for real site captures,
Pexels/Pixabay/Mixkit (license recorded) for footage. Install only what the run uses; record versions in `execution-logs/`.

Export: 1080×1920, 30 fps, H.264 yuv420p, AAC 48 kHz stereo, ≈ −14 LUFS, ≤ −1 dBTP, 15–30 s preferred (longer only if the story needs it),
essential content outside top 220 px / bottom 400 px / right button column.

## Gates before any upload (all required)
1. `python3 studio/scripts/qc_render.py <final.mp4> studio/quality-reports/<project>/qc` → `passed: true`.
2. `studio/scripts/strip_metadata.sh <final.mp4> <final.clean.mp4> <cover.png> <cover.clean.jpg>` → upload only the `.clean` files, then re-run QC on the clean file.
3. Independent review by the `creative-qc-reviewer` subagent from the actual frames/contact sheet/first-3 s frames/audio report:
   13 categories scored 1–10 with evidence; overall > 8 and none < 7. Max 2 substantial revision cycles; still failing → do not publish.
4. Anti-repetition vs `creative-intelligence/history.json` (last 30): no same opening + music + visual sequence + CTA combination; hook not reused.
5. `python3 studio/scripts/ledger.py check <project_id>` → safe.
If something can't be verified in the cloud (e.g. temporal playback feel), write it as **unverified** in the report and require human review.

## Persistence
Git (branch `auralith-studio`, small text files only): `creative-intelligence/` (mode, strategy, history, research), `references/`,
`assets/manifests/` (source URL, creator, license, commercial OK, download date, description, used-in), `analytics/` (insights snapshots,
publish ledger), `projects/<id>/` (storyboard, HyperFrames source, caption — no media), `quality-reports/<id>/` (qc.json, review.md, small PNGs),
`execution-logs/<date>.md`. Large media (MP4, WAV, footage) → Notion "Auralith Instagram — Content Log" file uploads; store the Notion URL in the manifest.
Never commit credentials or files > 5 MB.
