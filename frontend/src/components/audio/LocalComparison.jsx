"use client";

import { useEffect, useState } from "react";
import ABMasterPlayer from "@/components/audio/ABMasterPlayer";
import { measureFileLocally } from "@/lib/localLoudness";

export default function LocalComparison({ labels = ["Original mix", "Master"] }) {
  const [files, setFiles] = useState([null, null]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!files.every(Boolean)) return;
    let cancelled = false;
    const urls = [];
    async function prepare() {
      try {
        // Decode one at a time to limit peak memory on phones.
        const first = await measureFileLocally(files[0]);
        if (cancelled) return;
        const second = await measureFileLocally(files[1]);
        if (cancelled) return;
        const gap = second.integrated_lufs - first.integrated_lufs;
        for (const file of files) urls.push(URL.createObjectURL(file));
        setResult({ urls, gap });
      } catch {
        if (!cancelled) setError(true);
      }
    }
    prepare();
    return () => {
      cancelled = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [files]);

  return (
    <div className="mt-6 rounded-3xl border border-border-subtle p-5">
      <p className="text-sm text-text-secondary">Choose two short exports of the same passage with identical start times. Both files stay in your browser. Playback turns down the louder file to match integrated loudness.</p>
      <div className="my-5 grid gap-4 sm:grid-cols-2">
        {labels.map((label, i) => (
          <label key={label} className="min-w-0 text-sm font-semibold">
            {label}
            <input type="file" accept="audio/*,.wav,.mp3,.flac,.m4a" className="mt-2 block w-full text-sm font-normal file:mr-3 file:rounded-full file:bg-black file:px-4 file:py-2 file:text-white"
              onChange={(event) => {
                const next = event.target.files?.[0] || null;
                setResult(null);
                setError(false);
                setFiles((old) => old.map((file, index) => index === i ? next : file));
              }}
            />
          </label>
        ))}
      </div>
      {error ? <p role="alert">Could not measure both clips. Try shorter WAV or MP3 excerpts with audible music in a browser that supports Web Audio.</p>
        : result ? (
          <ABMasterPlayer beforeSrc={result.urls[0]} afterSrc={result.urls[1]}
            beforeLabel={labels[0]} afterLabel={labels[1]}
            beforeGainDb={Math.min(0, result.gap)} afterGainDb={Math.min(0, -result.gap)}
            defaultLevelMatch unavailableLabel="Select two playable audio clips to try again." />
        ) : files.every(Boolean) ? <p role="status">Measuring both clips…</p> : null}
    </div>
  );
}
