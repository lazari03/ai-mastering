#!/usr/bin/env bash
# Strip container/stream metadata from a finished render (and optional cover image)
# before it is uploaded anywhere. Lossless: streams are copied, not re-encoded.
#
# Removes: title/comment/encoder/creation_time/handler names, tool stamps such as
# hyperframes_version / hyperframes_renderer / Lavf encoder strings, chapters,
# GPS/location atoms, local file paths, and the x264 version/settings SEI
# (H.264 NAL type 6) embedded in the video bitstream.
# Keeps:   generic muxer handler names (VideoHandler/SoundHandler) and what playback needs (codec params, rotation-free 1080x1920, +faststart).
#
# This is privacy/hygiene only. It is NOT a way around disclosure: if a post needs
# Instagram's AI-content label or a "demo audio" / "Footage: Pexels" line, that is
# applied on the post itself regardless of file metadata.
#
# Usage: strip_metadata.sh <in.mp4> <out.mp4> [cover_in.(png|jpg) cover_out.jpg]
set -euo pipefail

in="${1:?input video}"; out="${2:?output video}"
[[ "$in" != "$out" ]] || { echo "in and out must differ" >&2; exit 2; }

ffmpeg -nostdin -hide_banner -loglevel error -y -i "$in" \
  -map 0:v:0 -map 0:a:0? -c copy -bsf:v filter_units=remove_types=6 \
  -map_metadata -1 -map_metadata:s -1 -map_chapters -1 \
  -metadata:s:v:0 language=und -metadata:s:a:0 language=und \
  -fflags +bitexact -flags:v +bitexact -flags:a +bitexact \
  -movflags +faststart \
  "$out"

if [[ $# -ge 4 ]]; then
  # Re-encode cover to a clean baseline JPEG (drops EXIF/XMP/ICC text chunks).
  ffmpeg -nostdin -hide_banner -loglevel error -y -i "$3" \
    -map_metadata -1 -frames:v 1 -q:v 2 -pix_fmt yuvj420p "$4"
fi

# Verify: fail loudly if any identifying tag survived.
leftover="$(ffprobe -v error -show_entries format_tags:stream_tags -of default=nw=1 "$out" \
  | grep -vE '^TAG:(major_brand|minor_version|compatible_brands|language|vendor_id)=|^TAG:handler_name=(VideoHandler|SoundHandler)$' || true)"
if [[ -n "$leftover" ]]; then
  echo "metadata still present in $out:" >&2; echo "$leftover" >&2; exit 1
fi
if LC_ALL=C grep -aqE 'x264 - core|hyperframes|Lavf[0-9]|/home/|/root/|/tmp/' "$out"; then
  echo "tool/path strings still embedded in $out" >&2; exit 1
fi
echo "stripped: $out"
