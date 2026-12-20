import crypto from "node:crypto";
import geoip from "geoip-lite";

import { getFirestore } from "../config/firebase.js";
import analyticsDb from "../config/analyticsDb.js";
import { sendSignal } from "./telemetryDeckService.js";

// ---------------------------------------------------------------------
// First-party analytics: visitors, sessions, events — stored in a local
// SQLite database (see config/analyticsDb.js for why: this used to be
// Firestore, and being by far the highest-volume write path in the app —
// a write on essentially every heartbeat/page-view/event, for every
// visitor, all day — is exactly what exhausted Firestore's free daily
// write quota. Everything else the app persists (users, jobs, billing)
// stays on Firestore; this migration is scoped to analytics only.
// There is no separate warehouse or aggregation table (yet) — admin
// queries read analytics_events/analytics_sessions directly and reduce in
// memory, which is the right amount of infrastructure for this app's
// actual traffic (see PERFORMANCE section of the spec this implements).
// ---------------------------------------------------------------------

const SESSION_INACTIVITY_MS = 30 * 60 * 1000; // 30 minutes — spec section 2
const CHECKOUT_ABANDON_MS = 30 * 60 * 1000; // spec section 8 — configurable here, one place

// Write throttles for ingestBatch's per-call bookkeeping writes (visitor/
// session lastSeenAt) — see the comments at each use site. These predate
// the SQLite move (they were originally what stood between this endpoint
// and Firestore's daily write quota) and are kept even without that quota
// pressure: this endpoint is still hit by every heartbeat/page-view/event
// from every visitor, all day, and there's no reason to churn a row on
// every single one of those when the value barely changes.
const VISITOR_LAST_SEEN_THROTTLE_MS = 5 * 60 * 1000;
const SESSION_LAST_SEEN_THROTTLE_MS = 2 * 60 * 1000;

const MAX_EVENTS_PER_REQUEST = 25;
const MAX_PROP_KEYS = 30; // server master_completed carries ~27 flat props (3 route + masteringTelemetry.js)
const MAX_STRING_LEN = 300;
const MAX_PATH_LEN = 300;

// Event-name allowlist — the ingestion endpoint rejects anything not in
// this set (spec section 32: "Never trust arbitrary frontend event
// properties" / "event-name allowlists"). Mirrors frontend/src/lib/
// analyticsEvents.js's ANALYTICS_EVENTS — if you add an event on one
// side, add it on the other, or it silently gets dropped here.
export const ALLOWED_EVENT_NAMES = new Set([
  "session_started",
  "session_ended",
  "page_view",
  "heartbeat",
  "primary_cta_clicked",
  "cta_click",
  "audio_upload_started",
  "audio_upload_completed",
  "audio_upload_failed",
  "analysis_started",
  "analysis_completed",
  "analysis_failed",
  "master_started",
  "master_completed",
  "master_failed",
  "second_master",
  "preview_started",
  "preview_before_selected",
  "preview_after_selected",
  "preview_completed",
  "original_played",
  "mastered_played",
  "advanced_analysis_opened",
  "download_clicked",
  "download_completed",
  "download_failed",
  "signup_started",
  "login",
  "login_completed",
  "pricing_view",
  "pricing_viewed",
  "plan_selected",
  "checkout_started",
  "begin_checkout",
  "checkout_redirected",
  "checkout_failed",
  "checkout_cancelled",
  "free_tool_opened",
  "free_tool_analysis_completed",
  "free_tool_master_cta_clicked",
  "password_reset_requested",
  "purchase",
  // Funnel events emitted by the frontend (signup completion, preset use).
  // "pricing_view" is already allowed above and stays the funnel name.
  "signup_completed",
  "preset_applied",
  "preset_saved",
  // Signed-out 30-second preview of the visitor's own track (/public/preview,
  // HeroQuickTry.jsx) and email verification completed after the fact —
  // both added 2026-10-28 with the "preview before signup" flow.
  "public_preview_started",
  "public_preview_completed",
  "public_preview_failed",
  "email_verified",
]);

// Backend-only event names — never accepted from the public /collect
// endpoint (a client could never legitimately claim "payment_succeeded"),
// only ever written directly by server code that just observed the real
// outcome itself (spec section 9: "sales must be server authoritative").
export const SERVER_ONLY_EVENT_NAMES = new Set([
  "sign_up",
  "payment_succeeded",
  "payment_failed",
  "refund_created",
  "subscription_created",
  "subscription_renewed",
  "subscription_cancelled",
  "subscription_expired",
  "checkout_abandoned", // derived at query time, never written directly either — see computeAbandonedCheckouts below
  "share_created", // the /jobs/:jobId/share route observes this directly; a client claiming it created a share link proves nothing
  "share_revoked",
  "share_downloaded",
  // Signed-out preview outcomes as the server saw them (/public/preview).
  "public_preview_rendered",
  "public_preview_render_failed",
]);

const SENSITIVE_QUERY_KEY_PATTERNS = [
  "token",
  "code",
  "email",
  "password",
  "session",
  "auth",
  "key",
  "secret",
  "dl",
];

function isUuid(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

// Strips anything that looks like a credential/identifier out of a path's
// query string before it's ever written to analytics_events — spec section
// 33's "central sanitizer." Applied server-side (not just trusted from the
// client) since this is the actual storage boundary.
export function sanitizePath(rawPath) {
  if (typeof rawPath !== "string" || !rawPath.startsWith("/")) return "/";
  const trimmed = rawPath.slice(0, MAX_PATH_LEN);
  const qIndex = trimmed.indexOf("?");
  if (qIndex === -1) return trimmed;
  const pathname = trimmed.slice(0, qIndex);
  let params;
  try {
    params = new URLSearchParams(trimmed.slice(qIndex + 1));
  } catch {
    return pathname;
  }
  for (const key of [...params.keys()]) {
    const lower = key.toLowerCase();
    if (SENSITIVE_QUERY_KEY_PATTERNS.some((needle) => lower.includes(needle))) {
      params.delete(key);
    }
  }
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

function sanitizeReferrer(referrer) {
  if (typeof referrer !== "string" || !referrer) return null;
  try {
    const url = new URL(referrer);
    return `${url.origin}${sanitizePath(url.pathname + url.search)}`.slice(0, MAX_STRING_LEN);
  } catch {
    return null;
  }
}

// Fallback only: the route passes the country middleware/clientIp.js
// already resolved (Cloudflare's CF-IPCountry, or this same offline DB on
// the real visitor IP). Offline lookup — no IP ever leaves this server.
// "::ffff:"-prefixed IPv4-in-IPv6 addresses need the prefix stripped or
// geoip-lite's lookup misses them entirely.
function resolveCountry(ip) {
  if (typeof ip !== "string" || !ip) return null;
  try {
    const normalized = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
    return geoip.lookup(normalized)?.country || null;
  } catch {
    return null;
  }
}

function referrerDomain(referrer) {
  if (typeof referrer !== "string" || !referrer) return null;
  try {
    return new URL(referrer).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

// Small, dependency-free UA read — this app only needs coarse buckets
// (mobile/tablet/desktop conversion comparisons, spec section 18's "are
// mobile users converting worse"), not a full device-detection library.
// Order matters: iOS user agents contain "like Mac OS X" and Android ones
// contain "Linux", so the specific platforms are tested first.
const BOT_UA = /bot|crawl|spider|slurp|facebookexternalhit|embedly|quora link preview|headlesschrome|lighthouse|pagespeed|pingdom|uptime|monitor|curl|wget|python-requests|axios|node-fetch|go-http-client/i;
export function isBotUserAgent(ua) {
  return typeof ua !== "string" || ua.length < 10 || BOT_UA.test(ua);
}

export function parseUserAgent(ua) {
  const s = typeof ua === "string" ? ua : "";
  const isIpad = /iPad/.test(s);
  const isAndroid = /Android/.test(s);
  const deviceCategory = isIpad || (isAndroid && !/Mobile/.test(s)) || /Tablet/i.test(s) ? "tablet" : /Mobi|iPhone|iPod|Android/i.test(s) ? "mobile" : "desktop";
  let browser = "other";
  if (/Edg(e|A|iOS)?\//.test(s)) browser = "edge";
  else if (/OPR\/|Opera/.test(s)) browser = "opera";
  else if (/SamsungBrowser\//.test(s)) browser = "samsung";
  else if (/Firefox\/|FxiOS\//.test(s)) browser = "firefox";
  else if (/CriOS\/|Chrome\//.test(s) && !/Chromium/.test(s)) browser = "chrome";
  else if (/Safari\//.test(s)) browser = "safari";
  let os = "other";
  if (/iPhone|iPad|iPod/.test(s)) os = "ios";
  else if (isAndroid) os = "android";
  else if (/Windows/.test(s)) os = "windows";
  else if (/CrOS/.test(s)) os = "chromeos";
  else if (/Mac OS X|Macintosh/.test(s)) os = "macos";
  else if (/Linux/.test(s)) os = "linux";
  return { deviceCategory, browser, os };
}

function sanitizeProps(props) {
  if (!props || typeof props !== "object" || Array.isArray(props)) return {};
  const out = {};
  let count = 0;
  for (const [key, value] of Object.entries(props)) {
    if (count >= MAX_PROP_KEYS) break;
    if (typeof key !== "string" || key.length === 0 || key.length > 60) continue;
    if (value == null) continue;
    if (typeof value === "string") {
      out[key] = key.toLowerCase().includes("path") || key.toLowerCase().includes("referrer") ? sanitizePath(value) : value.slice(0, MAX_STRING_LEN);
    } else if (typeof value === "number" && Number.isFinite(value)) {
      out[key] = value;
    } else if (typeof value === "boolean") {
      out[key] = value;
    } else {
      continue; // no nested objects/arrays — keeps this from becoming an arbitrary JSON sink (spec section 32)
    }
    count++;
  }
  return out;
}

export function newId() {
  return crypto.randomUUID();
}

// Whoever runs this dashboard shouldn't show up IN it — a founder testing
// their own product, logged into their own admin account, isn't "traffic."
// Still backed by Firestore (the users/{uid}.role field, same one
// requireAdmin.js reads) since that's low-volume — a handful of admin
// accounts, checked at most once per cache TTL, not a quota risk the way
// per-event analytics writes were. Cached with a short TTL rather than
// reading on every single event (recordServerEvent fires on nearly every
// mastering/checkout action): the role field changes rarely, so a few
// minutes of staleness costs nothing and saves a Firestore read per event.
const ADMIN_UID_CACHE_TTL_MS = 30 * 60 * 1000; // roles change ~never; each miss is a billed Firestore read
const adminUidCache = new Map(); // uid -> { isAdmin, expiresAt }
const ADMIN_UID_CACHE_MAX = 5000;

// Test seam: lets tests substitute a fake Firestore for the admin-role lookup.
let firestoreOverride = null;
export function _setFirestoreForTests(db) {
  firestoreOverride = db;
  adminUidCache.clear();
}

async function isAdminUid(uid) {
  if (!uid) return false;
  const cached = adminUidCache.get(uid);
  if (cached && cached.expiresAt > Date.now()) return cached.isAdmin;
  let isAdmin = false;
  try {
    const snap = await (firestoreOverride || getFirestore()).collection("users").doc(uid).get();
    isAdmin = snap.data()?.role === "admin";
  } catch (error) {
    console.error("isAdminUid check failed (treating as non-admin):", error.message);
  }
  // Bounded: /analytics/collect is unauthenticated and the uid comes from
  // the client (sendBeacon can't carry a token), so random uids would
  // otherwise grow this map without limit. Map keeps insertion order —
  // evict the oldest entry.
  if (adminUidCache.size >= ADMIN_UID_CACHE_MAX) adminUidCache.delete(adminUidCache.keys().next().value);
  adminUidCache.set(uid, { isAdmin, expiresAt: Date.now() + ADMIN_UID_CACHE_TTL_MS });
  return isAdmin;
}

// ---------------------------------------------------------------------
// Prepared statements — created once, reused across every call. better-
// sqlite3 is synchronous by design (no round trip to a separate DB
// process), which is what lets ingestBatch below read-then-write inside
// one atomic transaction without any of the async batching machinery the
// old Firestore version needed.
// ---------------------------------------------------------------------
// Which funnel flags a browser event sets on its session. One place, so
// the funnel definition can't drift between call sites:
// - "Track added" means the visitor used their OWN audio: the homepage
//   demo sample (input: "sample") is a click, not an upload.
// - A 30-second preview (signed-in `preview: true`, or the signed-out
//   /public/preview) is "heard a preview", never "mastered" — only a full
//   render counts as a master.
export function sessionFlagsForEvent(name, props = {}) {
  const flags = {};
  if (name === "audio_upload_completed" || name === "public_preview_started") flags.has_uploaded = 1;
  // Free-tool analysis is not a mastering upload.
  if (name === "analysis_completed") flags.has_analyzed = 1;
  if (name === "master_completed") {
    if (props?.preview === true) flags.has_previewed = 1;
    else flags.has_mastered = 1;
  }
  if (name === "public_preview_completed") flags.has_previewed = 1;
  if (name === "signup_completed") flags.has_signed_up = 1;
  if (name === "pricing_view" || name === "pricing_viewed") flags.has_viewed_pricing = 1;
  if (name === "checkout_started" || name === "begin_checkout") flags.has_started_checkout = 1;
  return flags;
}

const getVisitorStmt = analyticsDb.prepare("SELECT * FROM analytics_visitors WHERE visitor_id = ?");
const insertVisitorStmt = analyticsDb.prepare(`
  INSERT INTO analytics_visitors
    (visitor_id, uid, first_seen_at, last_seen_at, first_landing_page, first_referrer, first_referrer_domain,
     first_utm_source, first_utm_medium, first_utm_campaign, first_utm_content, first_utm_term, session_count)
  VALUES (@visitorId, @uid, @now, @now, @landingPage, @referrer, @referrerDomain,
          @utmSource, @utmMedium, @utmCampaign, @utmContent, @utmTerm, 0)
`);

const getSessionStmt = analyticsDb.prepare("SELECT * FROM analytics_sessions WHERE session_id = ?");
const insertSessionStmt = analyticsDb.prepare(`
  INSERT INTO analytics_sessions
    (session_id, visitor_id, uid, started_at, last_seen_at, ended_at, landing_page, exit_page, referrer,
     referrer_domain, utm_source, utm_medium, utm_campaign, utm_content, utm_term, device_category, browser,
     os, country, authenticated, is_new_visitor, page_view_count, active_ms, has_uploaded, has_analyzed,
     has_mastered, has_viewed_pricing, has_started_checkout, has_paid)
  VALUES
    (@sessionId, @visitorId, @uid, @now, @now, NULL, @landingPage, @landingPage, @referrer,
     @referrerDomain, @utmSource, @utmMedium, @utmCampaign, @utmContent, @utmTerm, @deviceCategory, @browser,
     @os, @country, @authenticated, @isNewVisitor, 0, 0, 0, 0,
     0, 0, 0, 0)
`);

const insertEventStmt = analyticsDb.prepare(`
  INSERT INTO analytics_events (session_id, visitor_id, uid, name, ts, path, props_json, active_ms, source)
  VALUES (@sessionId, @visitorId, @uid, @name, @ts, @path, @propsJson, @activeMs, @source)
`);

// ---------------------------------------------------------------------
// Ingestion — one batch of events from a single beacon/fetch call, all
// sharing one visitor/session/page context. Never throws outward: a
// caller (analyticsRoutes.js) always gets a 2xx-shaped result even if a
// write partially fails, because analytics must never surface as a
// user-facing error (spec section 31).
// ---------------------------------------------------------------------
// /analytics/collect is unauthenticated, so a body-supplied uid is just a
// claim. Only honour it when a Bearer token verifies and belongs to that uid;
// anything else is an anonymous visitor (no spoofing, no admin probing).
export async function resolveCollectUid(args) {
  return (await resolveCollectIdentity(args))?.uid || null;
}

// Same check, also returning the token's email (Meta CAPI hashes it; it is
// never stored by analytics).
export async function resolveCollectIdentity({ authHeader, bodyUid, verifyToken }) {
  if (typeof bodyUid !== "string" || !bodyUid || bodyUid.length > 128) return null;
  const match = typeof authHeader === "string" ? /^Bearer\s+(\S+)$/i.exec(authHeader) : null;
  if (!match) return null;
  try {
    const decoded = await verifyToken(match[1]);
    return decoded?.uid && decoded.uid === bodyUid ? { uid: bodyUid, email: typeof decoded.email === "string" ? decoded.email : null } : null;
  } catch {
    return null;
  }
}

export async function ingestBatch({ visitorId, sessionId, uid, ua, ip, country: knownCountry = null, isNewSession, context, events }) {
  if (!isUuid(visitorId) || !isUuid(sessionId)) {
    throw Object.assign(new Error("Invalid visitor/session id"), { status: 400 });
  }
  // Skip entirely, not just at query time — nothing about an admin's own
  // usage is written to analytics_visitors/analytics_sessions/
  // analytics_events at all, so it can never leak into a report even if a
  // future query forgets to filter it out.
  if (!Array.isArray(events) || events.length === 0) return { accepted: 0 };
  // Crawlers that execute JavaScript (Googlebot, Lighthouse, uptime
  // checkers) would otherwise count as visitors and dilute every rate.
  if (isBotUserAgent(ua)) return { accepted: 0 };
  const batchEvents = events.slice(0, MAX_EVENTS_PER_REQUEST).filter((e) => e && ALLOWED_EVENT_NAMES.has(e.name));
  if (batchEvents.length === 0) return { accepted: 0 };
  // Admin traffic is dropped, but the response is identical to a normal
  // accepted batch — otherwise /collect would reveal which uids are admins.
  if (uid && (await isAdminUid(uid))) {
    return { accepted: batchEvents.length };
  }

  const { deviceCategory, browser, os } = parseUserAgent(ua);
  const now = new Date().toISOString();
  const landingPage = sanitizePath(context?.landingPage || "/");
  const referrer = sanitizeReferrer(context?.referrer);
  const refDomain = referrerDomain(referrer);
  const utm = {
    source: typeof context?.utmSource === "string" ? context.utmSource.slice(0, 80) : null,
    medium: typeof context?.utmMedium === "string" ? context.utmMedium.slice(0, 80) : null,
    campaign: typeof context?.utmCampaign === "string" ? context.utmCampaign.slice(0, 80) : null,
    content: typeof context?.utmContent === "string" ? context.utmContent.slice(0, 80) : null,
    term: typeof context?.utmTerm === "string" ? context.utmTerm.slice(0, 80) : null,
  };
  // Coarse geography only, never the raw IP itself (spec section 3) —
  // resolved server-side from the request IP via an offline DB, never
  // trusted from the client (a visitor's browser has no legitimate way to
  // know its own IP-derived country, and letting it claim one would just
  // be spoofable garbage in the admin dashboard).
  const country = knownCountry || resolveCountry(ip);

  // One synchronous transaction — either the whole batch lands or none of
  // it does, and there's no network round trip in the middle to race
  // against (unlike the old Firestore batch.commit()).
  const run = analyticsDb.transaction(() => {
    const visitorRow = getVisitorStmt.get(visitorId);
    const isNewVisitor = !visitorRow;

    if (isNewVisitor) {
      insertVisitorStmt.run({
        visitorId,
        uid: uid || null,
        now,
        landingPage,
        referrer,
        referrerDomain: refDomain,
        utmSource: utm.source,
        utmMedium: utm.medium,
        utmCampaign: utm.campaign,
        utmContent: utm.content,
        utmTerm: utm.term,
      });
    } else {
      // Visitor-level lastSeenAt only ever feeds day-granularity retention
      // stats (getRetention) — it never needs per-heartbeat freshness, so
      // it's written at most once per this window instead of on every
      // ingest call. Same throttle principle as requireAuth.js's
      // LAST_ACTIVE_WRITE_THROTTLE_MS.
      const lastSeenStale = Date.now() - new Date(visitorRow.last_seen_at).getTime() > VISITOR_LAST_SEEN_THROTTLE_MS;
      // Links an anonymous visitor to the real account the FIRST time they
      // authenticate — never overwritten after that (spec section 2: "if
      // the visitor later creates/logs into an account, associate the
      // anonymous analytics identity with the internal user ID").
      const uidNeedsSet = uid && !visitorRow.uid;
      if (lastSeenStale || uidNeedsSet) {
        analyticsDb
          .prepare("UPDATE analytics_visitors SET last_seen_at = @lastSeenAt, uid = @uid WHERE visitor_id = @visitorId")
          .run({
            lastSeenAt: lastSeenStale ? now : visitorRow.last_seen_at,
            uid: uidNeedsSet ? uid : visitorRow.uid,
            visitorId,
          });
      }
    }

    const sessionRow = getSessionStmt.get(sessionId);
    const isTrulyNewSession = isNewSession || !sessionRow;

    if (isTrulyNewSession) {
      insertSessionStmt.run({
        sessionId,
        visitorId,
        uid: uid || null,
        landingPage,
        referrer,
        referrerDomain: refDomain,
        utmSource: utm.source,
        utmMedium: utm.medium,
        utmCampaign: utm.campaign,
        utmContent: utm.content,
        utmTerm: utm.term,
        deviceCategory,
        browser,
        os,
        country,
        authenticated: uid ? 1 : 0,
        isNewVisitor: isNewVisitor ? 1 : 0,
        now,
      });
      if (!isNewVisitor) {
        analyticsDb.prepare("UPDATE analytics_visitors SET session_count = session_count + 1 WHERE visitor_id = ?").run(visitorId);
      }
    } else {
      // Throttled more gently than the visitor write above (getLive's
      // "active in the last 5 minutes" window depends on this staying
      // reasonably fresh).
      const sessionStale = Date.now() - new Date(sessionRow.last_seen_at).getTime() > SESSION_LAST_SEEN_THROTTLE_MS;
      const uidChanged = uid && uid !== sessionRow.uid;
      // `authenticated` used to be written only on the session's first
      // batch, so someone who signed up or logged in mid-session stayed
      // "not registered" forever (and the dashboard showed mastering
      // sessions as unregistered). It now follows the uid: once a session
      // has a verified uid it is authenticated.
      const authNeedsSet = uid && !sessionRow.authenticated;
      if (sessionStale || uidChanged || authNeedsSet) {
        analyticsDb
          .prepare("UPDATE analytics_sessions SET last_seen_at = @lastSeenAt, uid = @uid, authenticated = @authenticated WHERE session_id = @sessionId")
          .run({ lastSeenAt: now, uid: uid || sessionRow.uid || null, authenticated: uid || sessionRow.authenticated ? 1 : 0, sessionId });
      }
    }

    // Dynamic per-event session patch, same shape as the old Firestore
    // merge patch — built as actual column names so the UPDATE below can
    // stay one generic statement instead of one per possible field.
    // Running totals seed from the real existing row when there is one
    // (matches the old Firestore logic's "sessionSnap.exists ?
    // sessionSnap.data().X : 0" — keyed off whether a row existed at all,
    // not off isTrulyNewSession, which can be true for a row that already
    // exists if the client mis-flags isNewSession).
    let runningPageViewCount = sessionRow?.page_view_count || 0;
    let runningActiveMs = sessionRow?.active_ms || 0;
    const sessionPatch = {};

    for (const evt of batchEvents) {
      const path = evt.path ? sanitizePath(evt.path) : null;
      const props = sanitizeProps(evt.props);
      const activeMsForEvent = typeof evt.activeMs === "number" && evt.activeMs > 0 && evt.activeMs < 3600000 ? Math.round(evt.activeMs) : null;
      insertEventStmt.run({
        sessionId,
        visitorId,
        uid: uid || null,
        name: evt.name,
        ts: evt.ts && Number.isFinite(evt.ts) ? new Date(evt.ts).toISOString() : now,
        path,
        propsJson: JSON.stringify(props),
        activeMs: activeMsForEvent,
        source: "frontend",
      });

      if (evt.name === "page_view") {
        sessionPatch.exit_page = path || sessionPatch.exit_page;
        runningPageViewCount += 1;
        sessionPatch.page_view_count = runningPageViewCount;
      }
      for (const [column, value] of Object.entries(sessionFlagsForEvent(evt.name, props))) sessionPatch[column] = value;

      if (activeMsForEvent) {
        runningActiveMs += activeMsForEvent;
        sessionPatch.active_ms = runningActiveMs;
      }

      // Not mirrored to TelemetryDeck from here — the browser sends its own
      // signals (see telemetryDeckService.js for why).
    }

    const patchKeys = Object.keys(sessionPatch);
    if (patchKeys.length > 0) {
      const setClause = patchKeys.map((k) => `${k} = @${k}`).join(", ");
      analyticsDb.prepare(`UPDATE analytics_sessions SET ${setClause} WHERE session_id = @sessionId`).run({ ...sessionPatch, sessionId });
    }
  });

  run();
  return { accepted: batchEvents.length };
}

// ---------------------------------------------------------------------
// Backend-authoritative events — written directly by server code that
// just observed the real outcome (payments, subscriptions, mastering
// job results), never routed through the public /collect endpoint. See
// spec section 1: "Backend events... written directly from the backend
// rather than relying on browser events."
// ---------------------------------------------------------------------
// Server-observed events that only know the uid but should still light up
// the funnel on the session that led to them. The browser's own
// signup_completed/begin_checkout can be lost (closed tab, blocked script);
// these are the authoritative copies.
const SESSION_ATTRIBUTED_SERVER_EVENTS = new Set(["payment_succeeded", "sign_up", "checkout_started", "checkout_failed", "master_started", "master_completed", "master_failed"]);

export async function recordServerEvent(name, { uid = null, sessionId = null, visitorId = null, props = {} } = {}) {
  try {
    if (uid && (await isAdminUid(uid))) return;
    // Webhook-driven events (Polar) only know the uid. Attribute them to the
    // user's most recent session so funnel/SEO/acquisition "Paid" counts work.
    // sessions.uid is only ever set from a verified token (see
    // resolveCollectUid), never from client-asserted input.
    if (uid && !sessionId && SESSION_ATTRIBUTED_SERVER_EVENTS.has(name)) {
      const row = analyticsDb
        .prepare("SELECT session_id, visitor_id FROM analytics_sessions WHERE uid = ? ORDER BY last_seen_at DESC LIMIT 1")
        .get(uid);
      if (row) {
        sessionId = row.session_id;
        visitorId = visitorId || row.visitor_id;
      }
    }
    // Stable provider/order and render identifiers make webhook retries
    // and duplicate server events harmless without collapsing distinct jobs.
    const dedupeKey = name === "payment_succeeded" ? props.order_id :
      ["master_started", "master_completed", "master_failed", "public_preview_rendered", "public_preview_render_failed"].includes(name) ? props.job_id : null;
    if (typeof dedupeKey === "string" && dedupeKey.length > 0) {
      const property = name === "payment_succeeded" ? "$.order_id" : "$.job_id";
      const duplicate = analyticsDb.prepare(
        "SELECT 1 FROM analytics_events WHERE name = ? AND source = 'backend' AND json_extract(props_json, ?) = ? LIMIT 1"
      ).get(name, property, dedupeKey);
      if (duplicate) return;
    }
    insertEventStmt.run({
      sessionId,
      visitorId,
      uid,
      name,
      ts: new Date().toISOString(),
      path: null,
      propsJson: JSON.stringify(sanitizeProps(props)),
      activeMs: null,
      source: "backend",
    });
    sendSignal(name, { uid, visitorId, sessionId, props: sanitizeProps(props) });
    if (sessionId) {
      const patch = {};
      if (name === "master_completed") patch.has_mastered = 1;
      if (name === "payment_succeeded") patch.has_paid = 1;
      if (name === "sign_up") patch.has_signed_up = 1;
      if (name === "checkout_started") patch.has_started_checkout = 1;
      const keys = Object.keys(patch);
      if (keys.length) {
        const setClause = keys.map((k) => `${k} = @${k}`).join(", ");
        try {
          analyticsDb.prepare(`UPDATE analytics_sessions SET ${setClause} WHERE session_id = @sessionId`).run({ ...patch, sessionId });
        } catch {
          // Non-fatal — same as the old Firestore .catch(() => {}) here.
        }
      }
    }
  } catch (error) {
    // Never let analytics recording break the caller (a webhook ack, a
    // mastering response) — spec section 31.
    console.error(`Failed to record backend analytics event "${name}" (non-fatal):`, error.message);
  }
}

// Normalizes a raw error into one of a small, fixed set of categories —
// spec section 7. Best-effort string matching against whatever the
// underlying service actually throws; extend the patterns here rather
// than inventing a new ad-hoc reason string at a call site.
export function normalizeMasteringFailure(error) {
  const msg = String(error?.message || error || "").toLowerCase();
  // The Python service's own concurrency cap rejecting a request (see
  // mastering.py's _master_slots) — a real, expected-under-load outcome,
  // not a bug, so it gets its own category rather than bucketing into
  // dsp_error/server_error and skewing "something's broken" error reports.
  if (msg.includes("capacity")) return "server_busy";
  if (msg.includes("timeout") || msg.includes("timed out")) return "processing_timeout";
  if (msg.includes("invalid") && (msg.includes("audio") || msg.includes("file"))) return "invalid_audio";
  if (msg.includes("unsupported") || msg.includes("format")) return "unsupported_format";
  if (msg.includes("too large") || msg.includes("file size")) return "file_too_large";
  // Before the worker check: an OOM-killed worker's message names both, and
  // "out of memory" is the actionable half.
  if (msg.includes("enospc") || msg.includes("no space") || msg.includes("memory")) return "resource_error";
  if (msg.includes("worker") || msg.includes("subprocess") || msg.includes("exit code")) return "worker_error";
  if (msg.includes("dsp") || msg.includes("processing")) return "dsp_error";
  if (msg.includes("network") || msg.includes("econnrefused") || msg.includes("fetch failed")) return "network_error";
  if (msg) return "server_error";
  return "unknown";
}

export function normalizeCheckoutFailure(error) {
  const msg = String(error?.message || error || "").toLowerCase();
  if (msg.includes("declin")) return "card_declined";
  if (msg.includes("insufficient")) return "insufficient_funds";
  if (msg.includes("authentication") || msg.includes("3d secure") || msg.includes("3ds")) return "authentication_failed";
  if (msg.includes("expired")) return "expired_card";
  if (msg.includes("cancel")) return "payment_cancelled";
  if (msg) return "provider_error";
  return "unknown";
}

export { SESSION_INACTIVITY_MS, CHECKOUT_ABANDON_MS };

// Account deletion: behaviour stays in the aggregate numbers, but nothing
// in the analytics store points back to the deleted account any more.
const unlinkStmts = ["analytics_visitors", "analytics_sessions", "analytics_events"].map((table) =>
  analyticsDb.prepare(`UPDATE ${table} SET uid = NULL WHERE uid = ?`)
);
export function unlinkUserAnalytics(uid) {
  if (!uid) return;
  analyticsDb.transaction(() => unlinkStmts.forEach((stmt) => stmt.run(uid)))();
}
