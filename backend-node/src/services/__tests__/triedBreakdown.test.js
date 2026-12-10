import { test } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

Object.assign(process.env, {
  ANALYTICS_DB_PATH: path.join(fs.mkdtempSync(path.join(os.tmpdir(), "tried-")), "analytics.db"),
});

const { default: db } = await import("../../config/analyticsDb.js");
const { getBehavior } = await import("../analyticsBehaviorService.js");

const now = new Date();
const ts = now.toISOString();
const session = db.prepare(
  "INSERT INTO analytics_sessions (session_id, visitor_id, started_at, last_seen_at, landing_page, page_view_count, active_ms) VALUES (?, ?, ?, ?, '/', 1, 20000)"
);
const event = db.prepare("INSERT INTO analytics_events (session_id, visitor_id, name, ts, path, props_json, source) VALUES (?, ?, ?, ?, '/', '{}', 'web')");

function seed(id, names) {
  session.run(id, `v-${id}`, ts, ts);
  for (const n of names) event.run(id, `v-${id}`, n, ts);
}

test("tried is split into upload vs free-tool-only, with per-group master rate", async () => {
  seed("s1", ["free_tool_analysis_completed"]);
  seed("s2", ["free_tool_analysis_completed"]);
  seed("s3", ["audio_upload_started", "master_started"]);
  seed("s4", ["audio_upload_started", "master_started", "master_completed"]);
  // tool + upload counts as an upload, never double counted
  seed("s5", ["free_tool_analysis_completed", "audio_upload_started"]);

  const r = await getBehavior({ from: new Date(now.getTime() - 3600e3), to: new Date(now.getTime() + 3600e3) });
  const by = Object.fromEntries(r.triedBreakdown.map((g) => [g.key, g]));
  assert.equal(by.upload.sessions, 3);
  assert.equal(by.upload.mastered, 1);
  assert.equal(by.tool_only.sessions, 2);
  assert.equal(by.tool_only.mastered, 0);
  assert.equal(by.tool_only.masterRate, 0);
  assert.equal(by.upload.sessions + by.tool_only.sessions, r.productJourney.find((s) => s.key === "tried").count);
});
