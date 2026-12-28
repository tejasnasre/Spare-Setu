"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { isConfiguredUrl, type DownloadConfig } from "@/config/links";

export function DownloadAction({
  config,
  configKey,
  className = "ts-button w-full",
  noteClassName = "mt-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--default)] p-3 text-xs leading-5 text-[var(--muted)]",
}: {
  config: DownloadConfig;
  configKey: string;
  className?: string;
  noteClassName?: string;
}) {
  const [showNote, setShowNote] = useState(false);
  const configured = isConfiguredUrl(config.url);

  if (configured) {
    return (
      <a
        href={config.url}
        download={config.url.startsWith("/") ? config.fileName : undefined}
        target={config.url.startsWith("http") ? "_blank" : undefined}
        rel={config.url.startsWith("http") ? "noopener noreferrer" : undefined}
        className={className}
      >
        <Download size={16} />
        {config.label}
      </a>
    );
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => setShowNote((v) => !v)}
        className={className}
      >
        <Download size={16} />
        {config.label}
      </button>
      {showNote ? (
        <p className={noteClassName}>
          Set <code className="font-mono">{configKey}</code> in{" "}
          <code className="font-mono">web/src/config/links.ts</code> or place{" "}
          <code className="font-mono">{config.fileName}</code> in{" "}
          <code className="font-mono">web/public/downloads/</code>.
        </p>
      ) : null}
    </div>
  );
}
