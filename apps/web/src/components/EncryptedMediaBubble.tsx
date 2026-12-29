import React, { useState } from "react";
import { Download, FileText, Image as ImageIcon, Mic, Video } from "lucide-react";
import type { NarayanApiClient } from "@narayan-chat/api-client";
import type { EncryptedMediaDescriptor } from "@narayan-chat/shared";
import { downloadAndDecryptMedia } from "../services/mediaClient";

interface EncryptedMediaBubbleProps {
  api: NarayanApiClient | null;
  descriptor: EncryptedMediaDescriptor;
}

export function EncryptedMediaBubble({ api, descriptor }: EncryptedMediaBubbleProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState(descriptor.fileName ?? "encrypted-file");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLoad = async () => {
    if (!api || loading || objectUrl) return;
    setLoading(true);
    setError(null);
    try {
      const res = await downloadAndDecryptMedia(api, descriptor);
      setObjectUrl(res.objectUrl);
      setFileName(res.fileName);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to decrypt media");
    } finally {
      setLoading(false);
    }
  };

  const icon =
    descriptor.category === "image" ? (
      <ImageIcon size={15} />
    ) : descriptor.category === "video" ? (
      <Video size={15} />
    ) : descriptor.category === "voice" ? (
      <Mic size={15} />
    ) : (
      <FileText size={15} />
    );

  const sizeKb = Math.max(1, Math.round(descriptor.ciphertextSize / 1024));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 190 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600 }}>
        {icon}
        <span>{descriptor.fileName ?? `Encrypted ${descriptor.category}`}</span>
        <span style={{ opacity: 0.7, fontWeight: 400 }}>({sizeKb} KB)</span>
      </div>

      {!objectUrl && (
        <button
          type="button"
          className="btn btn-secondary"
          style={{ padding: "4px 10px", fontSize: 12, alignSelf: "flex-start" }}
          disabled={loading}
          onClick={() => void handleLoad()}
        >
          <Download size={13} />
          {loading ? "Decrypting…" : descriptor.category === "voice" ? "Load Voice" : "Decrypt & View"}
        </button>
      )}

      {objectUrl && descriptor.category === "image" && (
        <img
          src={objectUrl}
          alt={fileName}
          style={{ maxWidth: 260, maxHeight: 240, borderRadius: 8, objectFit: "cover" }}
        />
      )}

      {objectUrl && descriptor.category === "video" && (
        <video
          src={objectUrl}
          controls
          style={{ maxWidth: 280, maxHeight: 220, borderRadius: 8, background: "#0d1b17" }}
        />
      )}

      {objectUrl && descriptor.category === "voice" && (
        <audio src={objectUrl} controls style={{ width: 240, height: 34 }} />
      )}

      {objectUrl && descriptor.category === "document" && (
        <a
          href={objectUrl}
          download={fileName}
          className="btn btn-secondary"
          style={{ padding: "4px 10px", fontSize: 12, alignSelf: "flex-start" }}
        >
          <Download size={13} />
          Save {fileName}
        </a>
      )}

      {error && <span style={{ color: "#b42318", fontSize: 11.5 }}>{error}</span>}
    </div>
  );
}
