"use client";

import { Eye, Radar, RotateCcw } from "lucide-react";
import { useState } from "react";

type Mode = "after" | "before";

const WAVE_SUPPLIERS = [
  {
    name: "Vidarbha Bearing House",
    area: "MIDC Hingna",
    dist: "2.4 km",
    match: "Cross-ref SKF 6205-2RSH",
    score: "0.94",
    reply: "6 min median",
  },
  {
    name: "Shree Ganesh Mill Stores",
    area: "MIDC Hingna",
    dist: "3.9 km",
    match: "Category dealer (Bearings)",
    score: "0.81",
    reply: "12 min median",
  },
  {
    name: "Apex Engineering Repairs",
    area: "Wadi",
    dist: "6.2 km",
    match: "Repair shop (Refurbished OK)",
    score: "0.76",
    reply: "18 min median",
  },
  {
    name: "MIHAN Automation & Drives",
    area: "MIHAN SEZ",
    dist: "18.1 km",
    match: "Auto-widen · NSK 6205DDU",
    score: "0.74",
    reply: "15 min median",
  },
  {
    name: "Butibori Industrial Spares",
    area: "MIDC Butibori",
    dist: "22.5 km",
    match: "Auto-widen · Exact FAG 6205-2RSR",
    score: "0.79",
    reply: "9 min median",
  },
] as const;

export function SmartMatchSimulator() {
  const [mode, setMode] = useState<Mode>("after");
  const [waveLimit, setWaveLimit] = useState<3 | 5>(3);

  const visible = WAVE_SUPPLIERS.slice(0, waveLimit);
  const clipValue =
    mode === "after" ? "circle(150% at 63% 22%)" : "circle(0% at 63% 22%)";

  return (
    <section id="smart-match" className="piece-3">
      <div className="work">
        <div className="ts-reveal-stage">
          {/* Base layer: Before Spare Setu */}
          <div className="ts-reveal-layer p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
              <span className="text-sm font-semibold text-[var(--fg)]">
                Before Spare Setu: Phone calls & courier waits
              </span>
              <span className="text-sm font-semibold text-[var(--danger-text)]">
                No local stock visibility
              </span>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-3">
              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--default)] p-4">
                <p className="text-xs font-medium text-[var(--muted)]">
                  Search method
                </p>
                <p className="mt-1 text-sm font-semibold text-[var(--fg)]">
                  Phone directory & WhatsApp forwards
                </p>
              </div>
              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--default)] p-4">
                <p className="text-xs font-medium text-[var(--muted)]">
                  Part matching
                </p>
                <p className="mt-1 text-sm font-semibold text-[var(--fg)]">
                  Misses SKF / FAG cross-references
                </p>
              </div>
              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--default)] p-4">
                <p className="text-xs font-medium text-[var(--muted)]">
                  Line stoppage
                </p>
                <p className="mt-1 text-sm font-semibold text-[var(--danger-text)]">
                  2–3 days waiting for outstation stock
                </p>
              </div>
            </div>
          </div>

          {/* Top reveal layer: Spare Setu Wave Routing */}
          <div
            className="ts-reveal-top bg-[var(--default)] p-6 sm:p-8"
            style={{ clipPath: clipValue }}
            aria-hidden={mode === "before"}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--fg)]">
                <Radar size={16} className="text-[var(--accent-text)]" />
                Smart Match: 50% text · 20% distance · 10% freshness · 10% trust · 10% reply speed
              </span>
              <span className="text-sm font-semibold text-[var(--success-text)]">
                {waveLimit === 3
                  ? "Wave 1: Top local matches"
                  : "Auto-widened across MIDC & MIHAN"}
              </span>
            </div>

            <div className="mt-4 space-y-2">
              {visible.map((s) => (
                <div
                  key={s.name}
                  className="flex flex-col justify-between gap-1.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 sm:flex-row sm:items-center"
                >
                  <div>
                    <span className="text-sm font-semibold text-[var(--fg)]">
                      {s.name}
                    </span>
                    <span className="ml-2 text-sm text-[var(--muted)]">
                      {s.area} · {s.dist} · {s.match}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-sm tabular-nums">
                    <span className="text-[var(--muted)]">{s.reply}</span>
                    <span className="font-semibold text-[var(--fg)]">
                      Score {s.score}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Control held right below the result per .piece-3 */}
      <div className="action flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setMode((m) => (m === "after" ? "before" : "after"))}
          className="ts-button ts-button--secondary"
        >
          {mode === "after" ? (
            <>
              <RotateCcw size={15} />
              Compare before Spare Setu
            </>
          ) : (
            <>
              <Eye size={15} />
              Reveal Spare Setu match
            </>
          )}
        </button>

        {mode === "after" ? (
          <button
            type="button"
            onClick={() => setWaveLimit((w) => (w === 3 ? 5 : 3))}
            className="ts-button"
          >
            {waveLimit === 3
              ? "Auto-widen to Butibori & MIHAN"
              : "Reset to Wave 1 (Hingna)"}
          </button>
        ) : null}
      </div>
    </section>
  );
}
