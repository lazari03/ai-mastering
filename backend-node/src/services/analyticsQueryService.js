import { getAuth, getFirestore } from "../config/firebase.js";
import { settings } from "../config/settings.js";
import analyticsDb from "../config/analyticsDb.js";
import { CHECKOUT_ABANDON_MS } from "./analyticsService.js";

// ---------------------------------------------------------------------
// Admin read/aggregation layer. Deliberately NOT a data warehouse (spec
// section 29/30): every function here reads the matching SQLite rows for
// the requested date range and reduces them in memory. That's the right
// amount of infrastructure for this app's actual traffic — if volume
// ever makes that slow, the fix is a scheduled rollup job writing daily
// summary rows, not swapping the whole storage model, and nothing below
// is structured in a way that would block adding that later.
//
// Rows come back from better-sqlite3 as plain JS objects with snake_case
// columns and 0/1 integers for booleans — the row mappers below
// (sessionFromRow/eventFromRow) are the one place that translates those
// into the camelCase/boolean/ISO-string shape every function here (and
// the frontend) already expects, so the business logic below reads
// exactly like it did against Firestore.
// ---------------------------------------------------------------------

function db() {
  return analyticsDb;
}

function sessionFromRow(row) {
  if (!row) return null;
  return {
    id: row.session_id,
    sessionId: row.session_id,
    visitorId: row.visitor_id,
    uid: row.uid,
    startedAt: row.started_at,
    lastSeenAt: row.last_seen_at,
    endedAt: row.ended_at,
    landingPage: row.landing_page,
    exitPage: row.exit_page,
    referrer: row.referrer,
    referrerDomain: row.referrer_domain,
    utmSource: row.utm_source,
    utmMedium: row.utm_medium,
    utmCampaign: row.utm_campaign,
    utmContent: row.utm_content,
    utmTerm: row.utm_term,
    deviceCategory: row.device_category,
    browser: row.browser,
    os: row.os,
    country: row.country,
    authenticated: Boolean(row.authenticated),
    isNewVisitor: Boolean(row.is_new_visitor),
    pageViewCount: row.page_view_count,
    activeMs: row.active_ms,
    hasUploaded: Boolean(row.has_uploaded),
    hasAnalyzed: Boolean(row.has_analyzed),
    hasMastered: Boolean(row.has_mastered),
    hasViewedPricing: Boolean(row.has_viewed_pricing),
    hasStartedCheckout: Boolean(row.has_started_checkout),
    hasPaid: Boolean(row.has_paid),
    hasPreviewed: Boolean(row.has_previewed),
    hasSignedUp: Boolean(row.has_signed_up),
  };
}

function eventFromRow(row) {
  if (!row) return null;
  let props = {};
  try {
    props = row.props_json ? JSON.parse(row.props_json) : {};
  } catch {
    props = {};
  }
  return {
    id: String(row.id),
    sessionId: row.session_id,
    visitorId: row.visitor_id,
    uid: row.uid,
    name: row.name,
    ts: row.ts,
    path: row.path,
    props,
    activeMs: row.active_ms,
    source: row.source,
  };
}

// A "unique visitor" count is only as good as the identifier it's keyed
// on. visitorId is a browser-local localStorage value — real, but it
// resets the moment someone clears storage, switches browsers, or opens
// a private window, so the same person can legitimately hold several of
// them. Once a session is authenticated we have something better: uid,
// the actual account, stable across every device and browser that person
// ever signs into. Preferring it here is what stops "the same logged-in
// user tested this 10 times from two browsers" from inflating a
// visitor-count metric — it does NOT touch pageViewCount/views (a real
// distinct visit each time still counts as a visit; only the "how many
// distinct people" tally collapses them). Anonymous traffic has no uid
// yet, so it falls back to visitorId exactly as before.
function identityKey(record) {
  return record.uid ? `uid:${record.uid}` : record.visitorId ? `visitor:${record.visitorId}` : null;
}

// Organic = arrived via a search engine's own results, not a paid click or
// a direct/social visit — utm_medium=organic (if a page ever sets it
// explicitly) or a referrer domain that's a known search engine with no
// utm params at all (the normal case: someone clicked a real Google
// result). This is intentionally simple pattern matching, not a full
// referrer-classification service — see analyticsQueryService.js's own
// section 25 note: Search Console remains the source of truth for
// queries/impressions/clicks, this only classifies what already reached
// us as organic vs. everything else.
const SEARCH_ENGINE_DOMAINS = ["google.", "bing.", "duckduckgo.", "yahoo.", "ecosia.", "yandex.", "baidu."];
function isOrganicSession(session) {
  if (session.utmMedium === "organic") return true;
  if (session.utmSource) return false; // any other explicit UTM is a tagged campaign, not organic
  return Boolean(session.referrerDomain) && SEARCH_ENGINE_DOMAINS.some((needle) => session.referrerDomain.includes(needle));
}

export const MAX_RANGE_DAYS = 366;
const MAX_RANGE_MS = MAX_RANGE_DAYS * 86400000;
const DEFAULT_RANGE_MS = 7 * 86400000;
export const LIVE_MAX_ROWS = 2000;

function toDate(value, fallback) {
  const d = value ? new Date(value) : null;
  return d && !Number.isNaN(d.getTime()) ? d : fallback;
}

// Resolves the named admin date-range shortcuts (spec section 18) plus an
// explicit from/to pair, and derives the equivalent immediately-preceding
// period for the "vs previous period" comparisons the Overview page shows.
export function resolveRange({ preset, from, to }) {
  const now = new Date();
  let rangeTo = toDate(to, now);
  let rangeFrom;
  if (from) {
    rangeFrom = toDate(from, new Date(now.getTime() - 7 * 86400000));
  } else {
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    switch (preset) {
      case "today":
        rangeFrom = startOfToday;
        break;
      case "yesterday": {
        rangeFrom = new Date(startOfToday.getTime() - 86400000);
        rangeTo = startOfToday;
        break;
      }
      case "365d":
        rangeFrom = new Date(startOfToday.getTime() - 365 * 86400000);
        break;
      case "90d":
        rangeFrom = new Date(startOfToday.getTime() - 90 * 86400000);
        break;
      case "30d":
        rangeFrom = new Date(startOfToday.getTime() - 30 * 86400000);
        break;
      case "7d":
      default:
        rangeFrom = new Date(startOfToday.getTime() - 7 * 86400000);
        break;
    }
  }
  // Bound the scan: admin reports read the whole range into memory
  // synchronously (better-sqlite3), which blocks the gateway event loop.
  if (rangeTo.getTime() > now.getTime()) rangeTo = now;
  if (rangeFrom.getTime() >= rangeTo.getTime()) rangeFrom = new Date(rangeTo.getTime() - DEFAULT_RANGE_MS);
  if (rangeTo.getTime() - rangeFrom.getTime() > MAX_RANGE_MS) rangeFrom = new Date(rangeTo.getTime() - MAX_RANGE_MS);
  const spanMs = rangeTo.getTime() - rangeFrom.getTime();
  const prevTo = new Date(rangeFrom.getTime());
  const prevFrom = new Date(rangeFrom.getTime() - spanMs);
  return { from: rangeFrom, to: rangeTo, prevFrom, prevTo };
}

// ISO 8601 strings sort lexicographically in the same order as
// chronologically, so a plain TEXT >= / < range comparison in SQL is
// exact — no date parsing needed on the SQLite side at all.
function fetchSessionsInRange(from, to) {
  const rows = db().prepare("SELECT * FROM analytics_sessions WHERE started_at >= ? AND started_at < ?").all(from.toISOString(), to.toISOString());
  // Link historical anonymous sessions only when this browser has a single
  // observed account. Never collapse two known accounts on a shared browser.
  const links = db().prepare(`SELECT visitor_id, MIN(uid) AS uid
    FROM (SELECT visitor_id, uid FROM analytics_visitors WHERE uid IS NOT NULL AND uid != ''
          UNION SELECT visitor_id, uid FROM analytics_sessions WHERE uid IS NOT NULL AND uid != '')
    GROUP BY visitor_id HAVING COUNT(DISTINCT uid) = 1`).all();
  const byVisitor = new Map(links.map((row) => [row.visitor_id, row.uid]));
  const sessions = rows.map(sessionFromRow).map((session) => ({
    ...session, uid: session.uid || byVisitor.get(session.visitorId) || null,
  }));
  // A historical free-tool flag is not evidence of a mastering upload.
  const ids = new Set(fetchEventsInRange(from, to, ["audio_upload_completed", "public_preview_started"])
    .map((e) => e.sessionId).filter(Boolean));
  return sessions.map((session) => ({ ...session, hasUploaded: ids.has(session.sessionId) }));
}

// Name filtering happens in SQL (idx_events_name_ts), not after loading
// every row: heartbeats are the bulk of analytics_events, and the old
// "SELECT * in range, then .filter() in JS" parsed all of them on every
// call — six times per Overview load.
const eventsStmtCache = new Map();
function fetchEventsInRange(from, to, names = null) {
  const range = [from.toISOString(), to.toISOString()];
  if (!names) {
    return db().prepare("SELECT * FROM analytics_events WHERE ts >= ? AND ts < ?").all(...range).map(eventFromRow);
  }
  if (names.length === 0) return [];
  const key = names.length;
  if (!eventsStmtCache.has(key)) {
    const placeholders = names.map(() => "?").join(", ");
    eventsStmtCache.set(key, db().prepare(`SELECT * FROM analytics_events WHERE name IN (${placeholders}) AND ts >= ? AND ts < ?`));
  }
  return eventsStmtCache.get(key).all(...names, ...range).map(eventFromRow);
}

function applySessionFilters(sessions, filters = {}) {
  return sessions.filter((s) => {
    if (filters.source && (s.utmSource || s.referrerDomain || "direct") !== filters.source) return false;
    if (filters.device && s.deviceCategory !== filters.device) return false;
    if (filters.country && s.country !== filters.country) return false;
    if (filters.landingPage && s.landingPage !== filters.landingPage) return false;
    if (filters.newOrReturning === "new" && !s.isNewVisitor) return false;
    if (filters.newOrReturning === "returning" && s.isNewVisitor) return false;
    return true;
  });
}

function pct(numerator, denominator) {
  if (!denominator) return 0;
  return Math.round((numerator / denominator) * 10000) / 100;
}

// Count distinct accounts whose first retained successful payment occurred
// inside the requested window. This is not lifetime acquisition: analytics
// retention may purge older transactions. Matches the Sales dashboard.
function firstRecordedPayers(from, to) {
  return db().prepare(`SELECT COUNT(*) AS total FROM (
    SELECT uid, MIN(ts) AS first_ts FROM analytics_events
    WHERE name = 'payment_succeeded' AND uid IS NOT NULL AND uid != ''
    GROUP BY uid
  ) WHERE first_ts >= ? AND first_ts < ?`).get(from.toISOString(), to.toISOString()).total;
}

function revenueByCurrency(events) {
  const totals = new Map();
  for (const e of events) {
    const currency = typeof e.props?.currency === "string" && /^[a-zA-Z]{3}$/.test(e.props.currency) ? e.props.currency.toUpperCase() : "UNKNOWN";
    const cents = Number(e.props?.amountCents);
    if (!Number.isFinite(cents)) continue;
    totals.set(currency, (totals.get(currency) || 0) + cents);
  }
  return [...totals].map(([currency, cents]) => ({ currency, amount: Math.round(cents) / 100 }));
}

// Read-only SQLite ingestion health for the authenticated admin overview.
// Row counts are storage diagnostics, NOT visitors or paying customers.
function databaseHealth() {
  const visitors = db().prepare("SELECT COUNT(*) AS count FROM analytics_visitors").get().count;
  const sessions = db().prepare("SELECT COUNT(*) AS count, MIN(started_at) AS oldest FROM analytics_sessions").get();
  const events = db().prepare("SELECT COUNT(*) AS count, MAX(ts) AS latest FROM analytics_events").get();
  const lastPayment = db().prepare("SELECT MAX(ts) AS latest FROM analytics_events WHERE name = 'payment_succeeded'").get().latest;
  return {
    visitorRows: visitors,
    sessionRows: sessions.count,
    eventRows: events.count,
    oldestSessionAt: sessions.oldest,
    latestEventAt: events.latest,
    latestPaymentAt: lastPayment,
  };
}

// PLANS pricing mirrored here for MRR estimation — see frontend/src/lib/
// pricing.js, the single source of truth for what these actually cost.
// Kept as a small constant map (not imported cross-project) since
// backend-node and frontend are separate deploys; if a price changes,
// update both. Monthly-equivalent EUR per product: annual plans count as
// price/12. (Previously only monthly Studio and All-Access were counted,
// so Indie and every annual subscriber were missing from MRR.)
function mrrProducts() {
  const p = settings.polarProducts;
  return [
    [p.planIndie, 4.99],
    [p.planStudio, 9.99],
    [p.planPro, 19.99],
    [p.planIndieAnnual, 49.9 / 12],
    [p.planStudioAnnual, 99.9 / 12],
    [p.planProAnnual, 199.9 / 12],
  ].filter(([productId]) => Boolean(productId));
}

// Subscriptions themselves stay in Firestore (users/{uid}.subscription) —
// that's low-volume, one doc per paying customer, nowhere near the
// analytics write pattern that forced the SQLite move.
async function estimateSubscriptionStats() {
  const products = mrrProducts();
  const counts = await Promise.all(
    products.map(([productId]) =>
      getFirestore().collection("users").where("subscription.status", "==", "active").where("subscription.productId", "==", productId).count().get()
    )
  );
  let activeSubscribers = 0;
  let mrr = 0;
  counts.forEach((snap, i) => {
    const n = snap.data().count;
    activeSubscribers += n;
    mrr += n * products[i][1];
  });
  return { activeSubscribers, mrr: Math.round(mrr * 100) / 100 };
}

// Job-level metrics deliberately exclude legacy events without a job ID
// from correlation; they still contribute to authoritative event totals.
export function summarizeMasteringJobs(events) {
  const jobs = new Map();
  const totals = { started: 0, completed: 0, failed: 0 };
  const durations = [];
  const seen = new Set();
  for (const e of [...events].sort((a,b) => String(a.ts).localeCompare(String(b.ts)))) {
    if (e.source !== "backend" || e.props?.preview === true) continue;
    const stage = { master_started: "started", master_completed: "completed", master_failed: "failed" }[e.name];
    if (!stage) continue;
    const id = e.props?.job_id;
    if (id) {
      const key = JSON.stringify([id, stage]);
      if (seen.has(key)) continue;
      seen.add(key);
      if (!jobs.has(id)) jobs.set(id, {});
      jobs.get(id)[stage] = true;
    }
    totals[stage]++;
    const ms = e.props?.processing_duration_ms;
    if (stage === "completed" && Number.isFinite(ms) && ms >= 0) durations.push(ms);
  }
  const resolved = [...jobs.values()].filter(j => j.started && (j.completed || j.failed));
  const failed = resolved.filter(j => j.failed && !j.completed).length;
  return { ...totals, correlatedJobs: jobs.size, unresolvedStarts: [...jobs.values()].filter(j => j.started && !j.completed && !j.failed).length,
    failureRate: resolved.length ? pct(failed, resolved.length) : null,
    avgProcessingMs: durations.length ? Math.round(durations.reduce((sum,n) => sum+n,0)/durations.length) : null };
}

export async function getOverview({ from, to, prevFrom, prevTo }) {
  const [subStats] = await Promise.all([estimateSubscriptionStats()]);
  const sessions = fetchSessionsInRange(from, to);
  const prevSessions = fetchSessionsInRange(prevFrom, prevTo);
  const paymentEvents = fetchEventsInRange(from, to, ["payment_succeeded"]);
  const prevPaymentEvents = fetchEventsInRange(prevFrom, prevTo, ["payment_succeeded"]);
  const cancelEvents = fetchEventsInRange(from, to, ["subscription_cancelled"]);
  const shareEvents = fetchEventsInRange(from, to, ["share_created"]);
  const downloadEvents = fetchEventsInRange(from, to, ["download_completed"]);
  const errorEvents = authoritative(fetchEventsInRange(from, to, FAILURE_EVENT_NAMES));
  // Sign-ups come from the server-observed sign_up event (written when an
  // account is actually created), not "authenticated session from a new
  // visitor" — that counted returning users on a fresh browser as sign-ups
  // and missed people who signed up on their second visit.
  const signupCount = fetchEventsInRange(from, to, ["sign_up"]).length;
  const prevSignupCount = fetchEventsInRange(prevFrom, prevTo, ["sign_up"]).length;

  const summarize = (list) => {
    const visitors = new Set(list.map(identityKey).filter(Boolean));
    const newVisitors = new Set(list.filter((s) => s.isNewVisitor).map(identityKey).filter(Boolean));
    const unique = (predicate) => new Set(list.filter(predicate).map(identityKey).filter(Boolean)).size;
    return {
    sessions: list.length,
    visitors: visitors.size,
    newVisitors: newVisitors.size,
    returningVisitors: visitors.size - newVisitors.size,
    uniqueUploads: unique((s) => s.hasUploaded),
    uniquePreviews: unique((s) => s.hasPreviewed),
    uniqueSignups: unique((s) => s.hasSignedUp),
    uniqueMasters: unique((s) => s.hasMastered),
    uniquePaid: unique((s) => s.hasPaid),
    uploads: list.filter((s) => s.hasUploaded).length,
    masters: list.filter((s) => s.hasMastered).length,
    pricingViews: list.filter((s) => s.hasViewedPricing).length,
    checkoutStarts: list.filter((s) => s.hasStartedCheckout).length,
    paid: list.filter((s) => s.hasPaid).length,
    previews: list.filter((s) => s.hasPreviewed).length,
    signups: list.filter((s) => s.hasSignedUp).length,
    avgActiveSeconds: list.length ? Math.round(list.reduce((sum, s) => sum + (s.activeMs || 0), 0) / list.length / 1000) : 0,
    };
  };

  const current = summarize(sessions);
  const previous = summarize(prevSessions);
  const jobNames = ["master_started", "master_completed", "master_failed"];
  const masteringJobs = summarizeMasteringJobs(fetchEventsInRange(from, to, jobNames));
  const previousJobs = summarizeMasteringJobs(fetchEventsInRange(prevFrom, prevTo, jobNames));
  const revenue = paymentEvents.reduce((sum, e) => sum + (e.props?.amountCents || 0), 0) / 100;
  const prevRevenue = prevPaymentEvents.reduce((sum, e) => sum + (e.props?.amountCents || 0), 0) / 100;

  const firstPayers = firstRecordedPayers(from, to);
  const previousFirstPayers = firstRecordedPayers(prevFrom, prevTo);
  const withDelta = (curr, prev) => ({ value: curr, previous: prev, deltaPct: prev ? Math.round(((curr - prev) / prev) * 1000) / 10 : null });

  return {
    range: { from, to, prevFrom, prevTo },
    databaseHealth: databaseHealth(),
    visitors: withDelta(current.visitors, previous.visitors),
    newVisitors: withDelta(current.newVisitors, previous.newVisitors),
    returningVisitors: withDelta(current.returningVisitors, previous.returningVisitors),
    signups: withDelta(signupCount, prevSignupCount),
    avgSessionSeconds: withDelta(current.avgActiveSeconds, previous.avgActiveSeconds),
    uploads: withDelta(current.uploads, previous.uploads),
    previews: withDelta(current.previews, previous.previews),
    masters: withDelta(masteringJobs.completed, previousJobs.completed),
    masteringJobs,
    pricingViews: withDelta(current.pricingViews, previous.pricingViews),
    checkoutStarts: withDelta(current.checkoutStarts, previous.checkoutStarts),
    newCustomers: withDelta(firstPayers, previousFirstPayers),
    paidAccounts: withDelta(new Set(paymentEvents.map((e) => e.uid).filter(Boolean)).size, new Set(prevPaymentEvents.map((e) => e.uid).filter(Boolean)).size),
    paymentTransactions: paymentEvents.length,
    revenueByCurrency: revenueByCurrency(paymentEvents),
    revenue: withDelta(revenue, prevRevenue),
    mrr: subStats.mrr,
    activeSubscribers: subStats.activeSubscribers,
    cancellations: cancelEvents.length,
    sharesCreated: shareEvents.length,
    downloadsCompleted: downloadEvents.length,
    errorCount: errorEvents.length,
    // Visitor conversion uses distinct identities on both sides.
    conversion: {
      visitorToUpload: pct(current.uniqueUploads, current.visitors),
      visitorToPreview: pct(current.uniquePreviews, current.visitors),
      visitorToSignup: pct(current.uniqueSignups, current.visitors),
      visitorToMaster: pct(current.uniqueMasters, current.visitors),
      visitorToPaid: withDelta(pct(current.uniquePaid, current.visitors), pct(previous.uniquePaid, previous.visitors)),
      // A completed checkout must belong to a session that initiated one;
      // unrelated late payments must not inflate conversion above 100%.
      checkoutToPaid: pct(sessions.filter((s) => s.hasStartedCheckout && s.hasPaid).length, current.checkoutStarts),
    },
  };
}

// One day-bucketed series for the Overview page's trend chart — visitors,
// masters, and revenue per calendar day across the requested range. Kept
// separate from getOverview() (which returns single totals) rather than
// folding buckets into it, so a caller that only needs the headline
// numbers isn't forced to pay for (or receive) a day-by-day breakdown too.
export async function getOverviewTimeseries({ from, to }) {
  const sessions = fetchSessionsInRange(from, to);
  const paymentEvents = fetchEventsInRange(from, to, ["payment_succeeded"]);

  const dayKey = (date) => date.toISOString().slice(0, 10);
  const buckets = new Map();
  for (let d = new Date(from); d < to; d.setUTCDate(d.getUTCDate() + 1)) {
    buckets.set(dayKey(d), { date: dayKey(d), visitorIds: new Set(), masters: 0, revenueCents: 0 });
  }
  // A range under a day still gets one bucket to plot (dayKey(from) itself),
  // rather than an empty chart.
  if (buckets.size === 0) buckets.set(dayKey(from), { date: dayKey(from), visitorIds: new Set(), masters: 0, revenueCents: 0 });

  const bucketFor = (date) => buckets.get(dayKey(date)) || [...buckets.values()][buckets.size - 1];

  for (const s of sessions) {
    const started = s.startedAt ? new Date(s.startedAt) : null;
    if (!started) continue;
    const bucket = bucketFor(started);
    if (!bucket) continue;
    bucket.visitorIds.add(identityKey(s));

  }
  const masterEvents = fetchEventsInRange(from, to, ["master_completed"]).filter(e => e.source === "backend" && e.props?.preview !== true);
  const seenJobs = new Set();
  for (const e of masterEvents) {
    if (e.props?.job_id && seenJobs.has(e.props.job_id)) continue;
    if (e.props?.job_id) seenJobs.add(e.props.job_id);
    const bucket = buckets.get(dayKey(new Date(e.ts)));
    if (bucket) bucket.masters++;
  }
  for (const e of paymentEvents) {
    const ts = e.ts ? new Date(e.ts) : null;
    if (!ts) continue;
    const bucket = bucketFor(ts);
    if (!bucket) continue;
    bucket.revenueCents += e.props?.amountCents || 0;
  }

  return [...buckets.values()].map((b) => ({
    date: b.date,
    visitors: b.visitorIds.size,
    masters: b.masters,
    revenue: Math.round(b.revenueCents) / 100,
  }));
}

// Strict preview-led acquisition path. Independent reach is exposed too,
// because direct purchases and returning customers legitimately skip steps.
export function buildSequentialFunnel(sessions, events) {
  const sessionKeys = new Map(sessions.map((s) => [s.sessionId, identityKey(s)]));
  const visitors = new Set([...sessionKeys.values()].filter(Boolean));
  const definitions = [
    { key: "upload", label: "Added Own Track", matches: (e) => ["audio_upload_completed", "public_preview_started"].includes(e.name) },
    { key: "preview", label: "Preview Generated", matches: (e) => e.name === "public_preview_completed" || e.name === "public_preview_rendered" || (e.name === "master_completed" && e.props?.preview === true) },
    { key: "signup", label: "Signed Up", matches: (e) => e.name === "sign_up" || e.name === "signup_completed" },
    { key: "master", label: "Full Master Completed", matches: (e) => e.name === "master_completed" && e.source === "backend" && e.props?.preview !== true },
    { key: "pricing", label: "Pricing Viewed", matches: (e) => ["pricing_view", "pricing_viewed"].includes(e.name) },
    { key: "checkout", label: "Checkout Started", matches: (e) => ["checkout_started", "begin_checkout"].includes(e.name) },
    { key: "paid", label: "Paid", matches: (e) => e.name === "payment_succeeded" && e.source === "backend" },
  ];
  const progress = new Map();
  const reach = definitions.map(() => new Set());
  const ordered = [...events].sort((a, b) => String(a.ts).localeCompare(String(b.ts)) || Number(a.id || 0) - Number(b.id || 0));
  for (const event of ordered) {
    const key = sessionKeys.get(event.sessionId);
    if (!key) continue;
    const index = definitions.findIndex((definition) => definition.matches(event));
    if (index < 0) continue;
    reach[index].add(key);
    if (index === (progress.get(key) || 0)) progress.set(key, index + 1);
  }
  const steps = [{ key: "visitors", label: "Visitors", count: visitors.size, reached: visitors.size },
    ...definitions.map(({ key, label }, index) => ({
      key, label, reached: reach[index].size,
      count: [...progress.values()].filter((n) => n > index).length,
    }))];
  return steps.map((step, i) => ({
    ...step,
    conversionFromPrevious: i === 0 ? (visitors.size ? 100 : 0) : pct(step.count, steps[i - 1].count),
    conversionFromVisitors: pct(step.count, visitors.size),
  }));
}

export async function getFunnel({ from, to, filters }) {
  const sessions = applySessionFilters(fetchSessionsInRange(from, to), filters);
  const events = fetchEventsInRange(from, to, [
    "audio_upload_completed", "public_preview_started", "public_preview_completed",
    "public_preview_rendered", "master_completed", "sign_up", "signup_completed",
    "pricing_view", "pricing_viewed", "checkout_started", "begin_checkout", "payment_succeeded",
  ]);
  return buildSequentialFunnel(sessions, events);
}

function sourceKeyFor(session) {
  if (session.utmSource) return session.utmSource;
  if (!session.referrerDomain) return "direct";
  return session.referrerDomain;
}

export async function getAcquisition({ from, to }) {
  const sessions = fetchSessionsInRange(from, to);
  const paymentEvents = fetchEventsInRange(from, to, ["payment_succeeded"]);
  const bySession = new Map(sessions.map((s) => [s.sessionId, s]));
  const byUid = new Map();
  const groups = new Map();
  const ensure = (key) => {
    if (!groups.has(key)) groups.set(key, {
      source: key, visitors: new Set(), newIds: new Set(), uploads: 0,
      masters: 0, checkouts: 0, customers: new Set(), revenueCents: 0,
      currencies: new Map(), paymentEvents: 0,
    });
    return groups.get(key);
  };

  for (const s of sessions) {
    const g = ensure(sourceKeyFor(s));
    const identity = identityKey(s);
    g.visitors.add(identity);
    if (s.isNewVisitor) g.newIds.add(identity);
    if (s.hasUploaded) g.uploads++;
    if (s.hasMastered) g.masters++;
    if (s.hasStartedCheckout) g.checkouts++;
    if (s.uid) {
      if (!byUid.has(s.uid)) byUid.set(s.uid, []);
      byUid.get(s.uid).push(s);
    }
  }
  for (const list of byUid.values()) list.sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));

  // Attribute each payment event once, using its verified session when
  // available, otherwise the last authenticated session before payment.
  // An event without an attributable session belongs to "unattributed",
  // never to every source the account happened to visit.
  for (const e of paymentEvents) {
    const exact = bySession.get(e.sessionId);
    const session = exact && (!e.uid || exact.uid === e.uid)
      ? exact
      : (byUid.get(e.uid) || []).find((s) => s.startedAt <= e.ts);
    const g = ensure(session ? sourceKeyFor(session) : "unattributed");
    if (e.uid) g.customers.add(e.uid);
    g.paymentEvents++;
    const cents = Number(e.props?.amountCents);
    if (!Number.isFinite(cents)) continue;
    const currency = typeof e.props?.currency === "string" && /^[a-z]{3}$/i.test(e.props.currency)
      ? e.props.currency.toUpperCase() : "UNKNOWN";
    g.revenueCents += cents; // legacy numeric for CSV exports; use revenueByCurrency in UI
    g.currencies.set(currency, (g.currencies.get(currency) || 0) + cents);
  }

  return [...groups.values()]
    .map((g) => ({
      source: g.source,
      visitors: g.visitors.size,
      newVisitors: g.newIds.size,
      uploads: g.uploads,
      masters: g.masters,
      checkouts: g.checkouts,
      customers: g.customers.size,
      paymentEvents: g.paymentEvents,
      revenue: Math.round(g.revenueCents) / 100,
      revenueByCurrency: [...g.currencies].map(([currency, cents]) => ({ currency, amount: Math.round(cents) / 100 })),
      conversion: pct(g.customers.size, g.visitors.size),
    }))
    .sort((a, b) => b.visitors - a.visitors);
}

// Per-page report (spec section 22) — driven primarily by real page_view
// events (views, unique visitors, true average active time from each
// event's own stored activeMs — see analyticsService.js's ingestBatch),
// with entrances/exits/downstream-funnel counts joined in from sessions
// (landingPage/exitPage/hasUploaded etc. are session-level facts, not
// per-page ones). Doubles as the SEO landing-page report (spec section
// 12) when the caller filters the result to entrance-heavy rows itself.
export async function getPages({ from, to }) {
  // page_view drives view/unique-visitor counts; heartbeat (a lightweight
  // ~10s ping the frontend only sends while a tab is actually visible and
  // the visitor has interacted recently — see analyticsClient.js) is what
  // actually carries real per-path active time, not page_view itself —
  // a page_view fires once, at the moment of arrival, before any time has
  // passed on it at all.
  const pageViewEvents = fetchEventsInRange(from, to, ["page_view"]);
  const heartbeatEvents = fetchEventsInRange(from, to, ["heartbeat"]);
  const sessions = fetchSessionsInRange(from, to);

  const groups = new Map();
  const ensure = (path) => {
    if (!groups.has(path)) groups.set(path, { path, visitors: new Set(), views: 0, activeMsTotal: 0, activeSamples: 0, entrances: 0, exits: 0, uploads: 0, masters: 0, pricingViews: 0, checkouts: 0, paid: 0 });
    return groups.get(path);
  };

  for (const e of pageViewEvents) {
    const g = ensure(e.path || "/");
    g.views++;
    if (e.visitorId) g.visitors.add(identityKey(e));
  }
  for (const e of heartbeatEvents) {
    if (typeof e.activeMs !== "number" || !e.path) continue;
    const g = ensure(e.path);
    g.activeMsTotal += e.activeMs;
    g.activeSamples++;
    if (e.visitorId) g.visitors.add(identityKey(e));
  }
  for (const s of sessions) {
    if (s.landingPage) {
      const g = ensure(s.landingPage);
      g.entrances++;
      if (s.hasUploaded) g.uploads++;
      if (s.hasMastered) g.masters++;
      if (s.hasViewedPricing) g.pricingViews++;
      if (s.hasStartedCheckout) g.checkouts++;
      if (s.hasPaid) g.paid++;
    }
    if (s.exitPage) ensure(s.exitPage).exits++;
  }

  return [...groups.values()]
    .map((g) => ({
      path: g.path,
      views: g.views,
      uniqueVisitors: g.visitors.size,
      entrances: g.entrances,
      exits: g.exits,
      avgActiveSeconds: g.visitors.size ? Math.round(g.activeMsTotal / g.visitors.size / 1000) : 0,
      uploads: g.uploads,
      masters: g.masters,
      pricingViews: g.pricingViews,
      checkouts: g.checkouts,
      paid: g.paid,
      conversion: pct(g.paid, g.entrances || g.views),
    }))
    .sort((a, b) => b.views - a.views);
}

// Spec section 24 — separates "which pages get traffic" from "which pages
// make money," which a plain visits-per-page table can't answer on its
// own. Scoped to organic sessions only (isOrganicSession above); paid/
// direct/social traffic is already covered by Acquisition and Pages.
export async function getSeoOverview({ from, to }) {
  const allSessions = fetchSessionsInRange(from, to);
  const paymentEvents = fetchEventsInRange(from, to, ["payment_succeeded"]);
  const sessions = allSessions.filter(isOrganicSession);

  const revenueByUid = new Map();
  for (const e of paymentEvents) {
    if (!e.uid) continue;
    revenueByUid.set(e.uid, (revenueByUid.get(e.uid) || 0) + (e.props?.amountCents || 0));
  }

  const visitors = new Set(sessions.map(identityKey));
  const newVisitors = sessions.filter((s) => s.isNewVisitor).length;
  const masters = sessions.filter((s) => s.hasMastered).length;
  const paidSessions = sessions.filter((s) => s.hasPaid);
  const revenue = paidSessions.reduce((sum, s) => sum + (s.uid ? revenueByUid.get(s.uid) || 0 : 0), 0) / 100;

  const byPage = new Map();
  for (const s of sessions) {
    const key = s.landingPage || "/";
    if (!byPage.has(key)) byPage.set(key, { path: key, visitors: new Set(), activeMsTotal: 0, uploads: 0, masters: 0, checkouts: 0, paid: 0, revenueCents: 0 });
    const g = byPage.get(key);
    g.visitors.add(identityKey(s));
    g.activeMsTotal += s.activeMs || 0;
    if (s.hasUploaded) g.uploads++;
    if (s.hasMastered) g.masters++;
    if (s.hasStartedCheckout) g.checkouts++;
    if (s.hasPaid) {
      g.paid++;
      g.revenueCents += s.uid ? revenueByUid.get(s.uid) || 0 : 0;
    }
  }

  return {
    organicVisitors: visitors.size,
    organicNewVisitors: newVisitors,
    organicMasters: masters,
    organicCustomers: paidSessions.length,
    organicRevenue: revenue,
    organicVisitorToPaid: pct(paidSessions.length, visitors.size),
    pages: [...byPage.values()]
      .map((g) => ({
        path: g.path,
        visitors: g.visitors.size,
        avgActiveSeconds: g.visitors.size ? Math.round(g.activeMsTotal / g.visitors.size / 1000) : 0,
        uploads: g.uploads,
        masters: g.masters,
        checkouts: g.checkouts,
        paid: g.paid,
        revenue: Math.round(g.revenueCents) / 100,
        conversion: pct(g.paid, g.visitors.size),
      }))
      .sort((a, b) => b.visitors - a.visitors),
  };
}

export async function getSales({ from, to }) {
  const paymentEvents = fetchEventsInRange(from, to, ["payment_succeeded"]);
  const failedEvents = fetchEventsInRange(from, to, ["checkout_failed"]);
  const subCreated = fetchEventsInRange(from, to, ["subscription_created"]);
  const subRenewed = fetchEventsInRange(from, to, ["subscription_renewed"]);
  const subCancelled = fetchEventsInRange(from, to, ["subscription_cancelled"]);
  const subExpired = fetchEventsInRange(from, to, ["subscription_expired"]);
  const refunds = fetchEventsInRange(from, to, ["refund_created"]);
  const sessions = fetchSessionsInRange(from, to);

  const revenue = paymentEvents.reduce((sum, e) => sum + (e.props?.amountCents || 0), 0) / 100;
  const checkoutStarted = sessions.filter((s) => s.hasStartedCheckout).length;
  // A succeeded checkout needs both initiation and payment in that session.
  // A late payment attributed to a different session is still a payment,
  // but must not make checkout conversion exceed its denominator.
  const checkoutSucceeded = sessions.filter((s) => s.hasStartedCheckout && s.hasPaid).length;
  const abandoned = sessions.filter((s) => s.hasStartedCheckout && !s.hasPaid && Date.now() - (s.lastSeenAt ? new Date(s.lastSeenAt).getTime() : 0) > CHECKOUT_ABANDON_MS).length;

  const failureReasons = {};
  for (const e of failedEvents) {
    const reason = e.props?.reason || "unknown";
    failureReasons[reason] = (failureReasons[reason] || 0) + 1;
  }

  return {
    revenue,
    revenueByCurrency: revenueByCurrency(paymentEvents),
    paidAccounts: new Set(paymentEvents.map((e) => e.uid).filter(Boolean)).size,
    paymentTransactions: paymentEvents.length,
    // Count distinct accounts whose earliest *recorded* successful payment
    // falls in this reporting window. Polar's webhook payloads do not set
    // isFirstPurchase; the old `filter(...).length || paymentEvents.length`
    // mislabeled renewals and repeat purchases as new customers.
    // Historical records beyond analytics retention are unavailable, so
    // this is "new in retained history", not lifetime customer acquisition.
    newCustomers: firstRecordedPayers(from, to),
    subscriptionsCreated: subCreated.length,
    renewals: subRenewed.length,
    cancellations: subCancelled.length,
    expirations: subExpired.length,
    refunds: refunds.length,
    checkout: {
      started: checkoutStarted,
      succeeded: checkoutSucceeded,
      failed: failedEvents.length,
      abandoned,
    },
    failureReasons: Object.entries(failureReasons)
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count),
  };
}

const FAILURE_EVENT_NAMES = ["audio_upload_failed", "analysis_failed", "master_failed", "checkout_failed", "public_preview_render_failed"];

// master_* is written twice: by the browser (masteringStore.js, including
// preview renders and client-side network errors) and by the server
// (masteringRoutes.js, real renders only, with a normalized `reason`).
// Counting both doubled every mastering failure. The server copy is the
// authoritative one.
const SERVER_AUTHORITATIVE = new Set(["master_started", "master_completed", "master_failed"]);
function authoritative(events) {
  return events.filter((e) => !(SERVER_AUTHORITATIVE.has(e.name) && e.source === "frontend"));
}

export async function getErrors({ from, to, prevFrom, prevTo }) {
  const events = authoritative(fetchEventsInRange(from, to, FAILURE_EVENT_NAMES));
  const prevEvents = authoritative(fetchEventsInRange(prevFrom, prevTo, FAILURE_EVENT_NAMES));

  const countBy = (list) => {
    const map = new Map();
    for (const e of list) {
      const reason = e.props?.reason || "unknown";
      const key = `${e.name}:${reason}`;
      if (!map.has(key)) map.set(key, { name: e.name, reason, count: 0, sessions: new Set(), firstSeen: e.ts, lastSeen: e.ts });
      const entry = map.get(key);
      entry.count++;
      if (e.sessionId) entry.sessions.add(e.sessionId);
      if (new Date(e.ts) < new Date(entry.firstSeen)) entry.firstSeen = e.ts;
      if (new Date(e.ts) > new Date(entry.lastSeen)) entry.lastSeen = e.ts;
    }
    return map;
  };

  const current = countBy(events);
  const previous = countBy(prevEvents);

  return [...current.values()]
    .map((e) => ({
      event: e.name,
      reason: e.reason,
      count: e.count,
      affectedSessions: e.sessions.size,
      firstSeen: e.firstSeen || null,
      lastSeen: e.lastSeen || null,
      previousCount: previous.get(`${e.name}:${e.reason}`)?.count || 0,
    }))
    .sort((a, b) => b.count - a.count);
}

// Who a session belongs to. A session row only carries uid if the person
// was signed in during THAT session, but analytics_visitors.uid is set the
// first time the browser ever authenticates. So an "anonymous" return
// visit from a browser that signed in last week still resolves to the
// account, which is exactly the case "who is this returning visitor?"
// needs. viaVisitor marks the weaker, browser-level link.
function withUser(session, linkedUid) {
  const uid = session.uid || linkedUid || null;
  return { ...session, userUid: uid, userLinkedVia: session.uid ? "session" : uid ? "visitor" : null, userEmail: null };
}

// Best-effort uid -> email lookup for one page of sessions (<= 100 uids,
// Firebase's getUsers batch limit). A failure here (Auth unreachable,
// credentials missing in tests) must never break the sessions list, so it
// degrades to "uid only".
async function attachEmails(sessions) {
  const uids = [...new Set(sessions.map((s) => s.userUid).filter(Boolean))].slice(0, 100);
  if (uids.length === 0) return sessions;
  try {
    const { users } = await getAuth().getUsers(uids.map((uid) => ({ uid })));
    const emails = new Map(users.map((u) => [u.uid, u.email || null]));
    return sessions.map((s) => (s.userUid ? { ...s, userEmail: emails.get(s.userUid) ?? null } : s));
  } catch (error) {
    console.warn("sessions: email lookup failed:", error?.message || error);
    return sessions;
  }
}

export async function listSessions({ from, to, filters = {}, limit = 50, cursor }) {
  // cursor is a plain row offset (opaque to the caller — the frontend
  // never inspects it, just echoes whatever nextCursor comes back). Plain
  // OFFSET is the right amount of complexity here: this dataset is one
  // admin's date-range query at a time, not a high-traffic paginated
  // public endpoint where OFFSET's O(n) cost would matter.
  const offset = Number(cursor) > 0 ? Number(cursor) : 0;
  const where = [];
  const params = [];
  // An ID search (session, visitor or user id pasted from somewhere) looks
  // across ALL retained history, not just the selected window: the point is
  // "show me everything this person/browser did", and a 7-day default
  // would silently hide their earlier visits.
  const q = typeof filters.q === "string" ? filters.q.trim() : "";
  if (q) {
    where.push("(s.session_id = ? OR s.visitor_id = ? OR s.uid = ? OR v.uid = ?)");
    params.push(q, q, q, q);
  } else {
    where.push("s.started_at >= ? AND s.started_at < ?");
    params.push(from.toISOString(), to.toISOString());
  }
  // In SQL rather than applySessionFilters so paging stays correct (a JS
  // filter after LIMIT returns short/empty pages while nextCursor says
  // there's more).
  if (filters.newOrReturning === "returning") where.push("s.is_new_visitor = 0");
  if (filters.newOrReturning === "new") where.push("s.is_new_visitor = 1");
  if (filters.identified) where.push("COALESCE(NULLIF(s.uid, ''), NULLIF(v.uid, '')) IS NOT NULL");
  const rows = db()
    .prepare(
      `SELECT s.*, NULLIF(v.uid, '') AS linked_uid FROM analytics_sessions s
       LEFT JOIN analytics_visitors v ON v.visitor_id = s.visitor_id
       WHERE ${where.join(" AND ")} ORDER BY s.started_at DESC LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);
  let sessions = rows.map((row) => withUser(sessionFromRow(row), row.linked_uid));
  sessions = applySessionFilters(sessions, filters);
  sessions = await attachEmails(sessions);
  return { sessions, nextCursor: rows.length === limit ? String(offset + limit) : null };
}

export async function getSessionDetail(sessionId) {
  const sessionRow = db()
    .prepare(
      `SELECT s.*, NULLIF(v.uid, '') AS linked_uid FROM analytics_sessions s
       LEFT JOIN analytics_visitors v ON v.visitor_id = s.visitor_id WHERE s.session_id = ?`
    )
    .get(sessionId);
  if (!sessionRow) return null;
  const eventRows = db().prepare("SELECT * FROM analytics_events WHERE session_id = ? ORDER BY ts ASC").all(sessionId);
  const [session] = await attachEmails([withUser(sessionFromRow(sessionRow), sessionRow.linked_uid)]);
  return { session, events: eventRows.map(eventFromRow) };
}

const LIVE_WINDOW_MS = 5 * 60 * 1000;

// "Real-time" here means "active in the last 5 minutes," refreshed by
// polling (see the frontend Live page) — not a websocket/SSE push feed.
// lastSeenAt is already updated on every event/heartbeat a session sends
// (ingestBatch), so this needs no new tracking, just a query scoped to
// "recently," instead of the explicit from/to range every other report
// here takes.
export async function getLive() {
  const since = new Date(Date.now() - LIVE_WINDOW_MS).toISOString();
  const rows = db().prepare("SELECT * FROM analytics_sessions WHERE last_seen_at >= ? ORDER BY last_seen_at DESC LIMIT ?").all(since, LIVE_MAX_ROWS);
  const sessions = rows.map(sessionFromRow);

  const countryCounts = new Map();
  const pageCounts = new Map();
  let activeMsTotal = 0;
  for (const s of sessions) {
    const country = s.country || "Unknown";
    countryCounts.set(country, (countryCounts.get(country) || 0) + 1);
    const page = s.exitPage || s.landingPage || "/";
    pageCounts.set(page, (pageCounts.get(page) || 0) + 1);
    activeMsTotal += s.activeMs || 0;
  }

  const sortedByCount = (map, key) =>
    [...map.entries()].map(([k, count]) => ({ [key]: k, visitors: count })).sort((a, b) => b.visitors - a.visitors);

  return {
    windowMinutes: LIVE_WINDOW_MS / 60000,
    activeVisitors: new Set(sessions.map((s) => s.visitorId)).size,
    avgActiveSeconds: sessions.length ? Math.round(activeMsTotal / sessions.length / 1000) : 0,
    countries: sortedByCount(countryCounts, "country"),
    pages: sortedByCount(pageCounts, "path"),
  };
}

// Deliberately visitorId-only, not identityKey() — retention/"did they
// come back" is a browser/device-return-rate question, distinct from the
// "how many distinct people" question the other reports ask. Folding
// logged-in cross-device visits together here would hide the exact thing
// this report exists to measure (whether the same browser came back).
export async function getRetention({ from, to }) {
  const sessions = fetchSessionsInRange(from, to);
  const visitorFirstLastSeen = new Map();
  for (const s of sessions) {
    const started = s.startedAt ? new Date(s.startedAt).getTime() : 0;
    const existing = visitorFirstLastSeen.get(s.visitorId);
    if (!existing) visitorFirstLastSeen.set(s.visitorId, { first: started, last: started, sessionCount: 1 });
    else {
      existing.first = Math.min(existing.first, started);
      existing.last = Math.max(existing.last, started);
      existing.sessionCount++;
    }
  }
  const uniqueVisitors = visitorFirstLastSeen.size;
  const returned = [...visitorFirstLastSeen.values()].filter((v) => v.sessionCount > 1).length;
  return {
    uniqueVisitors,
    returningVisitors: returned,
    returningPct: pct(returned, uniqueVisitors),
  };
}
