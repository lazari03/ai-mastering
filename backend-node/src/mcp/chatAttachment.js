import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { SUPPORTED_UPLOAD_EXTS } from "./config.js";
import { sniffAudioFamily, validateAudioFile } from "./audioValidation.js";
import { ToolError } from "./toolError.js";

// A URL from a tool argument is untrusted. Fetch only ChatGPT's file hosts,
// over HTTPS, without credentials, cross-host redirects or arbitrary URLs.
export function validateChatFileUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new ToolError("invalid_attachment", "Attach the audio file directly in ChatGPT."); }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash ||
      !(host === "files.openai.com" || host === "oaiusercontent.com" || host.endsWith(".oaiusercontent.com"))) {
    throw new ToolError("invalid_attachment", "Use an audio file attached to this ChatGPT conversation, not a pasted URL.");
  }
  return url;
}

const familyExt = { wav: ".wav", aiff: ".aiff", flac: ".flac", mp3: ".mp3", id3: ".mp3", aac: ".aac", mp4: ".m4a", ogg: ".ogg", asf: ".wma", webm: ".webm" };

export async function importChatAttachment({ file, uid, store, config, uploadDir, fetchImpl = fetch, now = () => Date.now() }) {
  const url = validateChatFileUrl(file.download_url);
  if (!file.file_id || file.file_id.length > 512) throw new ToolError("invalid_attachment", "Attach the audio file again.");
  let filename = path.basename(String(file.file_name || "").replace(/\\/g, "/")).replace(/[\x00-\x1f\x7f]/g, "").slice(0, 200);
  let ext = path.extname(filename).toLowerCase();
  if (ext && !SUPPORTED_UPLOAD_EXTS.includes(ext)) throw new ToolError("unsupported_format", "Attach a supported audio file (WAV, AIFF, FLAC, MP3, AAC/M4A, OGG, WMA or WebM).");
  if (store.countOpenUploads(uid) >= config.maxPendingUploadsPerUser) throw new ToolError("too_many_pending_uploads", "You have too many open uploads. Wait for them to expire and try again.", { retryable: true });
  const uploadId = crypto.randomBytes(16).toString("hex");
  const t = now();
  const urlExpires = t + config.uploadUrlTtlS * 1000;
  store.insertUpload({ upload_id: uploadId, uid, filename: filename || "track", ext, declared_bytes: null, created_at: t, url_expires_at: urlExpires, expires_at: t + config.uploadRetentionS * 1000 });
  if (!store.claimUploadForReceiving(uploadId)) throw new ToolError("upload_conflict", "Please attach the file again.");
  const temp = path.join(uploadDir, `mcp_${uploadId}.part`);
  let finalPath = temp;
  let received = 0;
  let response;
  const maxBytes = config.maxUploadMb * 1024 * 1024;
  try {
    response = await fetchImpl(url, { redirect: "error", signal: AbortSignal.timeout(90000), credentials: "omit" });
    if (!response.ok || !response.body) throw new ToolError("attachment_unavailable", "The attachment could not be retrieved. Attach it again and retry.", { retryable: true });
    const declared = Number(response.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > maxBytes) throw new ToolError("file_too_large", `Audio files must be at most ${config.maxUploadMb} MB.`);
    fs.mkdirSync(uploadDir, { recursive: true });
    const counter = new Transform({ transform(chunk, _encoding, cb) {
      received += chunk.length;
      if (received > maxBytes) return cb(new ToolError("file_too_large", `Audio files must be at most ${config.maxUploadMb} MB.`));
      cb(null, chunk);
    } });
    await pipeline(Readable.fromWeb(response.body), counter, fs.createWriteStream(temp, { flags: "wx", mode: 0o600 }));
    if (!ext) {
      const fd = fs.openSync(temp, "r");
      try {
        const head = Buffer.alloc(64);
        const n = fs.readSync(fd, head, 0, head.length, 0);
        ext = familyExt[sniffAudioFamily(head.subarray(0, n))];
      } finally { fs.closeSync(fd); }
      if (!ext) throw new ToolError("unsupported_format", "The attachment is not a recognizable audio file.");
      filename = (filename || "track") + ext;
    }
    finalPath = path.join(uploadDir, `mcp_${uploadId}${ext}`);
    fs.renameSync(temp, finalPath);
    const verdict = await validateAudioFile(finalPath, ext, { maxDurationMinutes: config.maxDurationMinutes });
    if (!verdict.ok) throw new ToolError(verdict.code, verdict.message);
    const uploadedAt = now();
    if (!store.markUploaded({ upload_id: uploadId, filename, ext, file_path: finalPath, size_bytes: received, duration_s: verdict.durationS ?? null, format: verdict.family, uploaded_at: uploadedAt, expires_at: uploadedAt + config.uploadRetentionS * 1000 })) {
      throw new ToolError("upload_conflict", "The upload was no longer available. Attach the file again.");
    }
    return { upload_id: uploadId, status: "uploaded", filename, size_bytes: received, duration_s: verdict.durationS ?? null, format: verdict.family, next_step: "The attachment is ready. Ask the user to confirm starting the paid master and its settings, then call start_mastering. Uploading did not consume a credit." };
  } catch (error) {
    try { await response?.body?.cancel(); } catch { /* already consumed */ }
    await fs.promises.unlink(finalPath).catch(() => {});
    if (finalPath !== temp) await fs.promises.unlink(temp).catch(() => {});
    const e = error instanceof ToolError ? error : new ToolError("attachment_unavailable", "The attachment could not be retrieved or read. Attach it again.", { retryable: true });
    store.markUploadRejected(uploadId, e.code, e.message);
    throw e;
  }
}
