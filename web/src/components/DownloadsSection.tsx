"use client";

import { Check, Monitor, Smartphone } from "lucide-react";
import { DownloadAction } from "@/components/DownloadAction";
import { SITE_LINKS, type DownloadConfig } from "@/config/links";

function DownloadSpec({
  config,
  configKey,
  kind,
}: {
  config: DownloadConfig;
  configKey: string;
  kind: "app" | "databridge";
}) {
  const Icon = kind === "app" ? Smartphone : Monitor;

  return (
    <div className="flex flex-col justify-between rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-6">
      <div>
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--default)] text-[var(--accent-text)]">
            <Icon size={18} />
          </span>
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-[var(--fg)]">
              {config.label}
            </h3>
            <p className="text-xs text-[var(--muted)]">{config.platform}</p>
            <p className="mt-1 inline-block rounded-[6px] border border-[var(--border)] bg-[var(--default)] px-2 py-0.5 font-mono text-xs text-[var(--muted)]">
              {config.fileName}
            </p>
          </div>
        </div>

        <ul className="mt-5 space-y-2">
          {config.highlights.map((item) => (
            <li key={item} className="flex items-start gap-2.5 text-sm">
              <Check
                size={15}
                className="mt-0.5 shrink-0 text-[var(--success-text)]"
              />
              <span className="leading-6 text-[var(--fg)]">{item}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-6 border-t border-[var(--border)] pt-5">
        <DownloadAction config={config} configKey={configKey} />
      </div>
    </div>
  );
}

export function DownloadsSection() {
  return (
    <section
      id="downloads"
      className="scroll-mt-16 border-b border-[var(--border)] bg-[var(--default)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-bold tracking-[-0.025em] text-[var(--fg)] sm:text-4xl">
            Download Spare Setu & DataBridge
          </h2>
          <p className="mt-3 text-base leading-7 text-[var(--muted)]">
            Install the Android app for shop-floor maintenance and dealer
            counters, and DataBridge on Windows to sync Excel stock sheets.
          </p>
        </div>

        <div className="mt-8 grid gap-6 md:grid-cols-2">
          <DownloadSpec
            config={SITE_LINKS.appDownload}
            configKey="SITE_LINKS.appDownload.url"
            kind="app"
          />
          <DownloadSpec
            config={SITE_LINKS.dataBridgeDownload}
            configKey="SITE_LINKS.dataBridgeDownload.url"
            kind="databridge"
          />
        </div>
      </div>
    </section>
  );
}
