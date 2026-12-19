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
    <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--default)] text-[var(--accent-text)]">
          <Icon size={18} />
        </span>
        <div className="min-w-0">
          <h3 className="text-base font-bold text-[var(--fg)]">
            {config.label}
          </h3>
          <p className="text-xs text-[var(--muted)]">{config.platform}</p>
          <p className="mt-1 inline-block rounded-[6px] border border-[var(--border)] bg-[var(--default)] px-2 py-0.5 font-mono text-xs text-[var(--muted)]">
            {config.fileName}
          </p>
        </div>
      </div>

      <ul className="mt-4 space-y-1.5">
        {config.highlights.map((item) => (
          <li key={item} className="flex items-start gap-2 text-xs">
            <Check
              size={14}
              className="mt-0.5 shrink-0 text-[var(--success-text)]"
            />
            <span className="leading-5 text-[var(--fg)]">{item}</span>
          </li>
        ))}
      </ul>

      <div className="mt-4">
        <DownloadAction config={config} configKey={configKey} />
      </div>
    </div>
  );
}

export function DownloadsSection() {
  return (
    <section id="downloads" className="piece-8">
      <div className="context space-y-4">
        <h2 className="text-2xl font-bold tracking-[-0.025em] text-[var(--fg)] sm:text-4xl">
          Put Spare Setu on shop-floor phones and office PCs
        </h2>
        <p className="text-base leading-7 text-[var(--muted)]">
          Maintenance and procurement teams run the Android app on the floor;
          dealers and stores install DataBridge on Windows to sync existing
          Excel stock.
        </p>
      </div>

      <div className="action flex flex-wrap items-center gap-3">
        <a
          href={SITE_LINKS.whatWeBuiltAnchor}
          className="ts-button ts-button--secondary"
        >
          Review What We Built
        </a>
        <a
          href={SITE_LINKS.demoVideoAnchor}
          className="ts-button ts-button--secondary"
        >
          Watch Demo Video
        </a>
      </div>

      <div className="work space-y-4">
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
    </section>
  );
}
