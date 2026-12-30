import fs from "node:fs";
import { importChatAttachment } from "./chatAttachment.js";
import { ToolError } from "./toolError.js";

// Shared across stateless MCP requests, bounded per-user and globally.
const active = new Set();
const number = (v) => typeof v === "number" && Number.isFinite(v) ? v : null;

export async function analyzeChatAudio({ file, mode, uid, store, config, uploadDir, attachmentFetch, analyzeAudio, now }) {
  if (active.has(uid) || active.size >= 2) throw new ToolError("server_busy", "Audio analysis is busy. Try again shortly.", { retryable: true });
  active.add(uid);
  let upload;
  try {
    // Analysis is a separate, zero-credit workflow; it cannot expose an
    // upload ID or any mastered audio. Keep this lightweight on the VPS.
    upload = await importChatAttachment({ file, uid, store, config: { ...config, maxUploadMb: Math.min(config.maxUploadMb, 25), maxDurationMinutes: Math.min(config.maxDurationMinutes, 5) }, uploadDir, fetchImpl: attachmentFetch, now });
    const record = store.getUploadForUser(upload.upload_id, uid);
    if (!record?.file_path) throw new ToolError("attachment_unavailable", "Attach the audio file again.");
    if (record.duration_s == null) throw new ToolError("invalid_audio", "Could not verify the duration. Try a WAV or MP3 under five minutes.");
    const raw = await analyzeAudio(mode, { path: record.file_path, filename: record.filename }).catch(() => { throw new ToolError("analysis_failed", "Audio analysis failed. Try a shorter WAV or MP3.", { retryable: true }); });
    if (mode === "chords") {
      if (typeof raw?.key !== "string" || !Number.isFinite(raw?.bpm) || !Array.isArray(raw.chords)) throw new ToolError("analysis_failed", "The analysis service returned an incomplete result.", { retryable: true });
      return { mode, filename: record.filename, key: raw.key, bpm: number(raw.bpm), duration_seconds: number(raw.duration), key_confidence: number(raw.key_confidence), bpm_confidence: number(raw.bpm_confidence), chords: raw.chords.filter(c => Number.isFinite(c.start) && Number.isFinite(c.end) && typeof c.chord === "string").slice(0, 500).map(c => ({ start: c.start, end: c.end, chord: c.chord })), truncated: raw.chords.length > 500, note: "Estimated musical key, tempo and chords; complex passages may be ambiguous. No mastering credit used." };
    }
    const a = raw?.analysis;
    if (!a || !Number.isFinite(a.integrated_lufs)) throw new ToolError("analysis_failed", "The analysis service returned an incomplete result.", { retryable: true });
    return { mode, filename: record.filename, integrated_lufs: number(a.integrated_lufs), true_peak_dbtp: number(a.true_peak_db), loudness_range_lu: number(a.loudness_range_lu), crest_factor_db: number(a.crest_factor_db), stereo_width: number(a.stereo_width_estimate), stereo_correlation: number(a.stereo_correlation), note: "Source audio measurements only. No audio preview, master or credit usage." };
  } finally {
    if (upload) {
      const record = store.getUploadForUser(upload.upload_id, uid);
      if (record?.file_path) await fs.promises.unlink(record.file_path).catch(() => {});
      store.markUploadExpired(upload.upload_id);
    }
    active.delete(uid);
  }
}
