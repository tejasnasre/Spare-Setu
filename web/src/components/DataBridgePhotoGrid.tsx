"use client";

import Image from "next/image";
import {
  ChevronLeft,
  ChevronRight,
  Columns3,
  Maximize2,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { DATABRIDGE_SCREENSHOTS } from "@/config/media";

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
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);
  const expanded =
    expandedIdx !== null ? (DATABRIDGE_SCREENSHOTS[expandedIdx] ?? null) : null;

  useEffect(() => {
    if (expandedIdx === null) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setExpandedIdx(null);
      } else if (e.key === "ArrowRight") {
        setExpandedIdx((i) =>
          i === null ? null : (i + 1) % DATABRIDGE_SCREENSHOTS.length,
        );
      } else if (e.key === "ArrowLeft") {
        setExpandedIdx((i) =>
          i === null
            ? null
            : (i - 1 + DATABRIDGE_SCREENSHOTS.length) %
              DATABRIDGE_SCREENSHOTS.length,
        );
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [expandedIdx]);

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
                <div
                  className={`group relative w-full overflow-hidden border-b border-[var(--border)] bg-white ${
                    isLastWide ? "aspect-[16/8]" : "aspect-[16/9]"
                  }`}
                >
                  <Image
                    src={shot.imageSrc}
                    alt={shot.imageAlt}
                    width={1600}
                    height={900}
                    className="pointer-events-none h-full w-full object-contain transition-transform duration-300 group-hover:scale-[1.01]"
                  />
                  <button
                    type="button"
                    onClick={() => setExpandedIdx(idx)}
                    aria-label={`Expand ${shot.title}`}
                    className="absolute inset-0 z-10 cursor-zoom-in bg-transparent focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--accent)]"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-3 top-3 z-20 inline-flex items-center gap-1.5 rounded-[8px] border border-[#d5dbe3] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#171717] transition-colors group-hover:border-[#f59e0a] group-hover:bg-[#fef3c7]"
                  >
                    <Maximize2 size={12} />
                    Expand
                  </span>
                </div>
                <figcaption className="flex items-start justify-between gap-4 p-5">
                  <div>
                    <h3 className="text-base font-bold text-[var(--fg)]">
                      {shot.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-6 text-[var(--muted)]">
                      {shot.caption}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExpandedIdx(idx)}
                    className="shrink-0 cursor-pointer rounded-[8px] border border-[var(--border)] bg-[var(--default)] px-3 py-1.5 text-xs font-semibold text-[var(--fg)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]"
                  >
                    View
                  </button>
                </figcaption>
              </figure>
            );
          })}
        </div>
      </div>

      {/* Portal lightbox modal rendered above sticky navbar */}
      {expanded && typeof document !== "undefined"
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label={expanded.title}
              onClick={() => setExpandedIdx(null)}
              style={{ zIndex: 100 }}
              className="fixed inset-0 flex items-center justify-center bg-black/80 p-4 sm:p-6"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-[14px] border border-[var(--border)] bg-[var(--surface)]"
              >
                <div className="flex items-center justify-between gap-4 border-b border-[var(--border)] px-5 py-3.5">
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-bold text-[var(--fg)]">
                      {expanded.title}
                    </h3>
                    <p className="truncate text-xs text-[var(--muted)]">
                      {expanded.caption}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedIdx((i) =>
                          i === null
                            ? null
                            : (i - 1 + DATABRIDGE_SCREENSHOTS.length) %
                              DATABRIDGE_SCREENSHOTS.length,
                        )
                      }
                      aria-label="Previous screenshot"
                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--default)] text-[var(--fg)] hover:bg-[var(--bg)]"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedIdx((i) =>
                          i === null
                            ? null
                            : (i + 1) % DATABRIDGE_SCREENSHOTS.length,
                        )
                      }
                      aria-label="Next screenshot"
                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--default)] text-[var(--fg)] hover:bg-[var(--bg)]"
                    >
                      <ChevronRight size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedIdx(null)}
                      aria-label="Close preview"
                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--default)] text-[var(--fg)] hover:bg-[var(--bg)]"
                    >
                      <X size={18} />
                    </button>
                  </div>
                </div>
                <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-white p-2 sm:p-4">
                  <Image
                    src={expanded.imageSrc}
                    alt={expanded.imageAlt}
                    width={1920}
                    height={1080}
                    className="max-h-[74vh] w-auto max-w-full object-contain"
                  />
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </section>
  );
}
