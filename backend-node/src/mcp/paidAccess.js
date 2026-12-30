import { decideMasterCharge } from "../services/masterEntitlement.js";
import { ToolError } from "./toolError.js";

export const paidPlan = (plan) => ["indie", "studio", "pro"].includes(plan);
export const PAID_REQUIRED = "Mastered audio in ChatGPT requires an active Auralith paid plan or a purchased single-master credit. Free previews and the free trial remain available on auralithforge.app.";

export function chatMasterDecision({ plan, snapshot, tier = "standard" }) {
  if (!snapshot) return { ok: false, code: "billing_unavailable", detail: "Couldn't confirm your allowance. Try again in a minute." };
  if (!paidPlan(plan) && !(snapshot.extraCredits > 0)) {
    return { ok: false, code: "paid_master_required", detail: PAID_REQUIRED };
  }
  // Pay-per-master users may have an unused website trial. Never spend that
  // free trial through MCP, even when the same account owns a paid credit.
  const paidSnapshot = paidPlan(plan) ? snapshot : { ...snapshot, masterQuota: { ...snapshot.masterQuota, remaining: 0 } };
  return decideMasterCharge({ plan, snapshot: paidSnapshot, tier, useStemSeparation: false });
}

export async function requireChatAllowance(uid, { readUserData, planFromUserData, entitlementsFromUserData }) {
  const data = await readUserData(uid).catch(() => null);
  const plan = data ? planFromUserData(data) : "free";
  const snapshot = data ? entitlementsFromUserData(data, plan) : null;
  const decision = chatMasterDecision({ plan, snapshot });
  if (!decision.ok) throw new ToolError(decision.code, decision.detail, { retryable: decision.code === "billing_unavailable", details: { plan } });
  return decision;
}

// The consumed reservation is the proof of payment, including historical
// jobs and a one-off credit that has already been spent. Checking only the
// user's current balance would wrongly block their last purchased master.
export async function hasPaidDelivery(ledger, uid, jobId) {
  const r = await ledger.get(jobId).catch(() => null);
  const part = r?.parts?.master;
  return Boolean(r?.uid === uid && r.jobId === jobId && r.state === "completed" && part?.status === "kept" &&
    ((part.kind === "credit" && part.counter === "extraMasterCredits") ||
      (part.kind === "quota" && part.counter === "masterQuota" && paidPlan(r.plan))));
}
