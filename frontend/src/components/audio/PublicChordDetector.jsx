"use client";

import { useEffect, useState } from "react";

import ChordDetector from "./ChordDetector";
import ChordAuthGate from "./ChordAuthGate";
import ToolMasteringBanner from "@/components/marketing/ToolMasteringBanner";
import FileDropzone from "@/components/ui/FileDropzone";
import { useAuthStore } from "@/store/authStore";
import { useEntitlementsStore } from "@/store/entitlementsStore";
import { trackEvent } from "@/lib/analytics";
import { useLanguage } from "@/lib/i18n";

/**
 * The public chord detector on /chord-detector (also the Key and BPM
 * finders). Analysis needs a registered account: anonymous sign-in is off,
 * so a signed-out visitor (or a leftover anonymous session) who hits
 * Analyse gets ChordAuthGate first. Signing up or logging in closes the
 * gate and leaves the file selected, so the next Analyse click runs it
 * here. ChordDetector.jsx is the same component the in-app Chords tab uses.
 */
export default function PublicChordDetector({ focus = "chords", sourceTool = "chord_detector" }) {
  const { t } = useLanguage();
  const { user, loading } = useAuthStore();
  const fetchEntitlements = useEntitlementsStore((s) => s.fetch);
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [fileSelection, setFileSelection] = useState(0);
  const [showGate, setShowGate] = useState(false);
  const registered = Boolean(user) && !user.isAnonymous;

  useEffect(() => {
    trackEvent("free_tool_opened", { source_tool: sourceTool });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (loading || !registered) return;
    fetchEntitlements();
  }, [loading, registered, fetchEntitlements]);

  useEffect(() => {
    if (!file) {
      setPreviewUrl("");
      return undefined;
    }
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  const trackAnalysis = () => trackEvent("free_tool_analysis_completed", { source_tool: sourceTool });
  const ready = !loading;
  const requireAccount = () => {
    if (registered) return true;
    setShowGate(true);
    return false;
  };

  return (
    <div className="relative">
      <FileDropzone
        id="publicChordFileInput"
        fileName={file?.name}
        onChange={(event) => {
          setFileSelection((selection) => selection + 1);
          setFile(event.target.files?.[0] || null);
        }}
        onRemove={() => {
          setFileSelection((selection) => selection + 1);
          setFile(null);
        }}
      />

      <div className="mt-4">
        {ready ? (
          <ChordDetector
            key={fileSelection}
            file={file}
            previewUrl={previewUrl}
            onAnalysisResult={trackAnalysis}
            focus={focus}
            sourceTool={sourceTool}
            beforeDetect={requireAccount}
            resultFooter={<ToolMasteringBanner sourceTool={sourceTool} />}
          />
        ) : (
          <p className="mt-3 text-xs text-text-secondary">{t("chordDetector.preparingUpload")}</p>
        )}
      </div>

      {showGate ? (
        <ChordAuthGate
          eyebrowKey="toolGate.eyebrow"
          titleKey="toolGate.title"
          bodyKey="toolGate.body"
          onClose={() => setShowGate(false)}
          onDone={() => setShowGate(false)}
        />
      ) : null}
    </div>
  );
}
