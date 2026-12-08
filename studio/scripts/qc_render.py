#!/usr/bin/env python3
"""Technical QC gate for an Auralith Forge reel render.

Produces the evidence the independent creative reviewer needs and fails (exit 1)
on hard technical violations. It does NOT judge creative quality — that is the
reviewer's job, from the frames this script writes.

Outputs into <outdir>:
  probe.json            ffprobe streams/format
  loudness.json         integrated LUFS, LRA, true peak (ffmpeg ebur128, 4x oversampled TP)
  first3s/f_XX.png      10 fps frame samples of the first three seconds
  scenes/scene_XXX.png  a frame after every detected cut (ffmpeg scene score)
  contact_sheet.png     4x4 sheet of evenly spaced frames
  qc.json               pass/fail per check + all measurements

Usage: qc_render.py <video.mp4> <outdir> [--max-mb 100] [--lufs -14] [--lufs-tol 1.5] [--tp-max -1.0]
Only needs ffmpeg/ffprobe (no Python deps).
"""
import argparse, json, re, subprocess, sys
from pathlib import Path


def run(cmd):
    return subprocess.run(cmd, capture_output=True, text=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video"); ap.add_argument("outdir")
    ap.add_argument("--max-mb", type=float, default=100.0)
    ap.add_argument("--lufs", type=float, default=-14.0)
    ap.add_argument("--lufs-tol", type=float, default=1.5)
    ap.add_argument("--tp-max", type=float, default=-1.0)
    ap.add_argument("--scene-threshold", type=float, default=0.3)
    a = ap.parse_args()

    v, out = Path(a.video), Path(a.outdir)
    out.mkdir(parents=True, exist_ok=True)
    checks, m = {}, {}

    p = run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(v)])
    if p.returncode:
        print(p.stderr, file=sys.stderr); sys.exit(2)
    probe = json.loads(p.stdout)
    (out / "probe.json").write_text(json.dumps(probe, indent=2))
    vs = next((s for s in probe["streams"] if s["codec_type"] == "video"), {})
    as_ = next((s for s in probe["streams"] if s["codec_type"] == "audio"), {})
    num, den = (vs.get("r_frame_rate", "0/1").split("/") + ["1"])[:2]
    fps = float(num) / float(den or 1)
    dur = float(probe["format"].get("duration", 0))
    size_mb = int(probe["format"].get("size", 0)) / 1e6
    m.update(width=vs.get("width"), height=vs.get("height"), fps=round(fps, 3), vcodec=vs.get("codec_name"),
             pix_fmt=vs.get("pix_fmt"), acodec=as_.get("codec_name"), sample_rate=as_.get("sample_rate"),
             channels=as_.get("channels"), duration_s=round(dur, 3), size_mb=round(size_mb, 2))

    checks["resolution_1080x1920"] = (vs.get("width"), vs.get("height")) == (1080, 1920)
    checks["fps_30"] = abs(fps - 30) < 0.01
    checks["h264_yuv420p"] = vs.get("codec_name") == "h264" and vs.get("pix_fmt") == "yuv420p"
    checks["aac_48k_stereo"] = as_.get("codec_name") == "aac" and as_.get("sample_rate") == "48000" and as_.get("channels") == 2
    checks["duration_5_to_90s"] = 5 <= dur <= 90
    checks["size_ok"] = size_mb <= a.max_mb

    # Loudness (ffmpeg ebur128 true peak is 4x oversampled)
    l = run(["ffmpeg", "-nostdin", "-hide_banner", "-i", str(v), "-map", "0:a:0",
             "-af", "ebur128=peak=true:framelog=quiet", "-f", "null", "-"])
    tail = l.stderr[l.stderr.rfind("Summary:"):]
    def grab(label):
        mm = re.search(label + r":\s+(-?[\d.]+|-inf)", tail)
        return float(mm.group(1)) if mm and mm.group(1) != "-inf" else None
    loud = {"integrated_lufs": grab("I"), "lra_lu": grab("LRA"), "true_peak_dbtp": grab("Peak")}
    (out / "loudness.json").write_text(json.dumps(loud, indent=2))
    m.update(loud)
    il, tp = loud["integrated_lufs"], loud["true_peak_dbtp"]
    checks["loudness_target"] = il is not None and abs(il - a.lufs) <= a.lufs_tol
    checks["true_peak_ok"] = tp is not None and tp <= a.tp_max

    # Clipping / digital silence in the audio
    vd = run(["ffmpeg", "-nostdin", "-hide_banner", "-i", str(v), "-map", "0:a:0", "-af", "volumedetect", "-f", "null", "-"]).stderr
    mx = re.search(r"max_volume:\s+(-?[\d.]+) dB", vd)
    m["sample_peak_dbfs"] = float(mx.group(1)) if mx else None
    checks["no_sample_clipping"] = m["sample_peak_dbfs"] is not None and m["sample_peak_dbfs"] < 0.0
    sd = run(["ffmpeg", "-nostdin", "-hide_banner", "-i", str(v), "-map", "0:a:0", "-af",
              "silencedetect=n=-60dB:d=1.5", "-f", "null", "-"]).stderr
    m["silences_over_1_5s"] = len(re.findall(r"silence_start", sd))

    # Black / frozen frames
    bd = run(["ffmpeg", "-nostdin", "-hide_banner", "-i", str(v), "-vf", "blackdetect=d=0.5:pic_th=0.98", "-an", "-f", "null", "-"]).stderr
    m["black_segments"] = len(re.findall(r"black_start", bd))
    fd = run(["ffmpeg", "-nostdin", "-hide_banner", "-i", str(v), "-vf", "freezedetect=n=0.002:d=1.5", "-an", "-f", "null", "-"]).stderr
    m["frozen_segments_over_1_5s"] = len(re.findall(r"freeze_start", fd))
    checks["no_black_first_second"] = not re.search(r"black_start:0(\.0+)?\b", bd)

    # Evidence frames for the reviewer
    (out / "first3s").mkdir(exist_ok=True); (out / "scenes").mkdir(exist_ok=True)
    run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", str(v), "-t", "3", "-vf", "fps=10,scale=540:-2", "-start_number", "0", str(out / "first3s/f_%02d.png")])
    sc = run(["ffmpeg", "-nostdin", "-hide_banner", "-y", "-i", str(v), "-vf",
              f"select='gt(scene,{a.scene_threshold})',showinfo,scale=360:-2", "-vsync", "vfr", str(out / "scenes/scene_%03d.png")])
    cuts = [float(t) for t in re.findall(r"pts_time:([\d.]+)", sc.stderr)]
    m["cut_times_s"] = [round(t, 2) for t in cuts]
    m["cuts"] = len(cuts)
    m["avg_shot_s"] = round(dur / (len(cuts) + 1), 2) if dur else None
    n = 16
    step = max(dur / n, 0.1)
    run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", str(v), "-vf",
         f"fps=1/{step:.3f},scale=270:-2,tile=4x4", "-frames:v", "1", str(out / "contact_sheet.png")])

    # Metadata hygiene (strip_metadata.sh must have run)
    tags = run(["ffprobe", "-v", "error", "-show_entries", "format_tags:stream_tags", "-of", "default=nw=1", str(v)]).stdout
    bad = [t for t in tags.splitlines() if not re.match(
        r"TAG:(major_brand|minor_version|compatible_brands|language|vendor_id)=|TAG:handler_name=(VideoHandler|SoundHandler)$", t)]
    blob = v.read_bytes()
    embedded = [s for s in (b"x264 - core", b"hyperframes", b"/home/", b"/root/", b"/tmp/") if s in blob]
    m["leftover_metadata"] = bad + [e.decode() for e in embedded]
    checks["metadata_stripped"] = not m["leftover_metadata"]

    result = {"video": str(v), "passed": all(checks.values()), "checks": checks, "measurements": m,
              "not_verified_here": ["creative quality", "hook strength", "subtitle wording vs speech",
                                    "A/B loudness matching inside segments (measure per segment separately)"]}
    (out / "qc.json").write_text(json.dumps(result, indent=2))
    print(json.dumps(result, indent=2))
    sys.exit(0 if result["passed"] else 1)


if __name__ == "__main__":
    main()
