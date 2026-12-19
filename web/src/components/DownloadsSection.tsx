"use client";

import { Check, Download, Monitor, Smartphone } from "lucide-react";
import { useState } from "react";
import {
  isConfiguredUrl,
  SITE_LINKS,
  type DownloadConfig,
} from "@/config/links";

function DownloadCard({
  config,
  kind,
}: {
  config: DownloadConfig;
  kind: "app" | "databridge";
}) {
  const [showNote, setShowNote] = useState(false);
  const configured = isConfiguredUrl(config.url);
  const Icon = kind === "app" ? Smartphone : Monitor;

  return (
    <div className="flex flex-col justify-between rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-6">
      <div>
        <div className="flex items-start justify-between gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--default)] text-[var(--accent)]">
            <Icon size={20} />
          </span>
          <span className="rounded-[6px] border border-[var(--border)] bg-[var(--default)] px-2.5 py-1 font-mono text-xs text-[var(--muted)]">
            {config.fileName}
          </span>
        </div>

        <h3 className="mt-5 text-xl font-bold text-[var(--fg)]">
          {config.label}
        </h3>
        <p className="mt-1 text-sm font-medium text-[var(--muted)]">
          {config.platform}
        </p>

        <ul className="mt-5 space-y-2.5">
          {config.highlights.map((item) => (
            <li key={item} className="flex items-start gap-2.5 text-sm">
              <Check
                size={16}
                className="mt-0.5 shrink-0 text-[var(--success)]"
              />
              <span className="leading-6 text-[var(--fg)]">{item}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-7 border-t border-[var(--border)] pt-5">
        {configured ? (
          <a
            href={config.url}
            download={config.url.startsWith("/") ? config.fileName : undefined}
            target={config.url.startsWith("http") ? "_blank" : undefined}
            rel={
              config.url.startsWith("http") ? "noopener noreferrer" : undefined
            }
            className="inline-flex w-full items-center justify-center gap-2 rounded-[10px] bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)]"
          >
            <Download size={16} />
            {config.label}
          </a>
        ) : (
          <div>
            <button
              type="button"
              onClick={() => setShowNote((v) => !v)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-[10px] bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)]"
            >
              <Download size={16} />
              {config.label}
            </button>
            {showNote ? (
              <p className="mt-3 rounded-[8px] border border-[var(--border)] bg-[var(--default)] p-3 text-xs leading-5 text-[var(--muted)]">
                Set{" "}
                <code className="font-mono text-[var(--fg)]">
                  {kind === "app"
                    ? "SITE_LINKS.appDownload.url"
                    : "SITE_LINKS.dataBridgeDownload.url"}
                </code>{" "}
                in{" "}
                <code className="font-mono text-[var(--fg)]">
                  web/src/config/links.ts
                </code>{" "}
                (or place{" "}
                <code className="font-mono text-[var(--fg)]">
                  {config.fileName}
                </code>{" "}
                in{" "}
                <code className="font-mono text-[var(--fg)]">
                  web/public/downloads/
                </code>
                ) to enable direct download.
              </p>
            ) : (
              <p className="mt-2.5 text-center text-xs text-[var(--muted)]">
                File link configurable in{" "}
                <code className="font-mono">src/config/links.ts</code>
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function DownloadsSection() {
  return (
    <section
      id="downloads"
      className="border-b border-[var(--border)] bg-[var(--default)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-bold tracking-[-0.02em] text-[var(--fg)] sm:text-4xl">
            Download Spare Setu for shop floors and office PCs
          </h2>
          <p className="mt-3 text-base leading-7 text-[var(--muted)]">
            Run the mobile app on Android to raise and answer requests in
            seconds, and install DataBridge on Windows to sync existing Excel
            inventory sheets.
          </p>
        </div>

        <div className="mt-8 grid gap-6 md:grid-cols-2">
          <DownloadCard config={SITE_LINKS.appDownload} kind="app" />
          <DownloadCard
            config={SITE_LINKS.dataBridgeDownload}
            kind="databridge"
          />
        </div>
      </div>
    </section>
  );
}
