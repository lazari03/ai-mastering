import { ToolError } from "./toolError.js";

// Read-only site analytics for the site owner, over MCP. Same query functions
// as the /analytics/admin/* routes. Access needs BOTH:
//   * the admin:read scope, which is never advertised and is only granted when
//     an admin ticks the box on the consent page (index.js), and
//   * role === "admin" on the user's Firestore doc, re-read on every call, so
//     removing the role cuts access off immediately.
// Aggregates only: the per-session report (it carries emails) is left out, and
// identifying keys are stripped from everything else as a backstop.

export const ANALYTICS_REPORTS = {
  live: "visitors on the site right now (ignores the dates)",
  overview: "visitors, signups, uploads, masters, customers, revenue, MRR vs the previous period",
  trend: "daily visitors, masters and revenue",
  funnel: "conversion from visit to paid",
  acquisition: "results by traffic source",
  pages: "results by page",
  seo: "organic search traffic and landing pages",
  sales: "revenue, subscriptions, refunds, checkout failures",
  errors: "errors users hit, by event and reason",
  retention: "how many people come back",
  behavior: "where visitors stop, and a ranked list of what to fix",
};

const IDENTIFYING_KEYS = new Set(["uid", "useruid", "email", "useremail", "visitorid", "sessionid", "ip"]);

export function stripIdentifiers(value) {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(stripIdentifiers);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([k]) => !IDENTIFYING_KEYS.has(k.toLowerCase().replace(/_/g, "")))
        .map(([k, v]) => [k, stripIdentifiers(v)]),
    );
  }
  return value;
}

export async function isAdminUser(readUserData, uid) {
  return (await readUserData(uid))?.role === "admin";
}

export async function runAnalyticsReport({ uid, readUserData, reports, report, days, now }) {
  let admin;
  try {
    admin = await isAdminUser(readUserData, uid);
  } catch {
    throw new ToolError("admin_check_failed", "Couldn't verify admin access right now. Try again in a minute.", { retryable: true });
  }
  if (!admin) throw new ToolError("forbidden", "This account isn't an Auralith Forge admin.");
  const to = now();
  const range = reports.resolveRange({ from: new Date(to - days * 86400_000).toISOString(), to: new Date(to).toISOString() });
  return { report, range: report === "live" ? null : stripIdentifiers(range), data: stripIdentifiers(await reports[report](range)) };
}
