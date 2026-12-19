"use client";

import Image from "next/image";
import { Columns3, Maximize2, RefreshCw, ShieldCheck, X } from "lucide-react";
import { useEffect, useState } from "react";
import {
  DATABRIDGE_SCREENSHOTS,
  type DataBridgeScreenshot,
} from "@/config/media";

const HIGHLIGHTS = [
  {
    icon: RefreshCw,
    title: "Excel changes reflected in real time",
    body: "Save a new row or change stock quantity and rate directly in Microsoft Excel—DataBridge detects the diff immediately and routes new items to POST /v1/inventory, price or quantity updates to PATCH /v1/inventory, and unchanged stock to POST /confirm.",
  },
  {
    icon: Columns3,
    title: "Map imperfect and different columns without hassle",
    body: "Every shop keeps spreadsheets differently—missing SKU columns, unnamed columns, or custom labels like 'Stock', 'Price (Col C)', and 'Make'. DataBridge auto-suggests mappings, shows live sample values beside each dropdown, and saves the layout in SQLite so you only map once.",
  },
  {
    icon: ShieldCheck,
    title: "Live app inventory with duplicate-safe IDs",
    body: "When an Excel sheet has no SKU column, DataBridge assigns stable internal part IDs locally in SQLite and links them to Spare Setu Cloud. Reordering rows or adding new entries in Excel updates the mobile app in real time without creating duplicates.",
  },
] as const;

export function DataBridgePhotoGrid() {
  const [expanded, setExpanded] = useState<DataBridgeScreenshot | null>(null);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  return (
    <section
      id="databridge"
      className="scroll-mt-16 border-b border-[var(--border)] bg-[var(--default)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-3xl">
          <h2 className="text-2xl font-bold tracking-[-0.025em] text-[var(--fg)] sm:text-4xl">
            DataBridge: live Excel-to-app inventory sync
          </h2>
          <p className="mt-3 text-base leading-7 text-[var(--muted)]">
            Keep using your existing Excel workbooks—DataBridge connects your
            spreadsheet directly to Spare Setu so mobile buyers always see
            up-to-date stock.
          </p>
        </div>

        {/* Clear text explanation of real-time sync + hassle-free column mapping */}
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5"
              >
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--default)] text-[var(--accent-text)]">
                    <Icon size={17} />
                  </span>
                  <h3 className="text-sm font-bold text-[var(--fg)] sm:text-base">
                    {item.title}
                  </h3>
                </div>
                <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
                  {item.body}
                </p>
              </div>
            );
          })}
        </div>

        {/* 5 real DataBridge screenshots grid */}
        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {DATABRIDGE_SCREENSHOTS.map((shot, idx) => {
            const isLastWide = idx === DATABRIDGE_SCREENSHOTS.length - 1;
            return (
              <figure
                key={shot.id}
                className={`overflow-hidden rounded-[14px] border border-[var(--border)] bg-[var(--surface)] ${
                  isLastWide ? "md:col-span-2" : ""
                }`}
              >
                <button
                  type="button"
                  onClick={() => setExpanded(shot)}
                  aria-label={`Enlarge ${shot.title}`}
                  className={`group relative block w-full overflow-hidden border-b border-[var(--border)] bg-white text-left ${
                    isLastWide ? "aspect-[16/8]" : "aspect-[16/9]"
                  }`}
                >
                  <Image
                    src={shot.imageSrc}
                    alt={shot.imageAlt}
                    fill
                    sizes={
                      isLastWide
                        ? "(max-width: 768px) 100vw, 1152px"
                        : "(max-width: 768px) 100vw, 576px"
                    }
                    className="object-contain transition-transform duration-300 group-hover:scale-[1.01]"
                  />
                  <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-[8px] border border-[#e5e7eb] bg-white/90 px-2.5 py-1 text-xs font-semibold text-[#262626] opacity-90 transition-opacity group-hover:opacity-100">
                    <Maximize2 size={12} />
                    Expand
                  </span>
                </button>
                <figcaption className="p-5">
                  <h3 className="text-base font-bold text-[var(--fg)]">
                    {shot.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-6 text-[var(--muted)]">
                    {shot.caption}
                  </p>
                </figcaption>
              </figure>
            );
          })}
        </div>
      </div>

      {/* Lightbox modal for inspecting dense Excel & table screenshots */}
      {expanded ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={expanded.title}
          onClick={() => setExpanded(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 sm:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-6xl overflow-hidden rounded-[14px] border border-[var(--border)] bg-[var(--surface)]"
          >
            <div className="flex items-center justify-between gap-4 border-b border-[var(--border)] px-5 py-3.5">
              <div>
                <h3 className="text-base font-bold text-[var(--fg)]">
                  {expanded.title}
                </h3>
                <p className="text-xs text-[var(--muted)]">
                  {expanded.caption}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExpanded(null)}
                aria-label="Close preview"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--default)] text-[var(--fg)] hover:bg-[var(--bg)]"
              >
                <X size={18} />
              </button>
            </div>
            <div className="relative aspect-[16/9] w-full bg-white">
              <Image
                src={expanded.imageSrc}
                alt={expanded.imageAlt}
                fill
                sizes="100vw"
                className="object-contain"
              />
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
