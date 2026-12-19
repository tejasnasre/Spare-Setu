"use client";

import { AlertCircle, Check, CheckCircle2, Radar, ShieldAlert } from "lucide-react";
import { useState } from "react";

type ScenarioId = "crossref" | "substitute";
type WaveMode = "wave1" | "widened";

const SCENARIOS = {
  crossref: {
    label: "FAG 6205-2RSR (Cross-reference in stock)",
    query: "FAG 6205-2RSR",
    normalised: "62052RSR",
    summary:
      "Even when a shop lists SKF instead of FAG, Spare Setu's catalog alias table matches equivalent manufacturers immediately.",
    wave1Suppliers: [
      {
        name: "Vidarbha Bearing House",
        area: "MIDC Hingna",
        distanceKm: 2.4,
        matchType: "Cross-ref (SKF 6205-2RSH)",
        score: 0.94,
        replyTime: "6 min median",
        freshness: "Confirmed 2 d ago",
      },
      {
        name: "Shree Ganesh Mill Stores",
        area: "MIDC Hingna",
        distanceKm: 3.9,
        matchType: "Category dealer (Bearings)",
        score: 0.81,
        replyTime: "12 min median",
        freshness: "Broadcast alert",
      },
      {
        name: "Apex Engineering Repairs",
        area: "Wadi",
        distanceKm: 6.2,
        matchType: "Repair shop (Refurbished OK)",
        score: 0.76,
        replyTime: "18 min median",
        freshness: "Confirmed 5 d ago",
      },
    ],
    widenedSuppliers: [
      {
        name: "Butibori Industrial Spares",
        area: "MIDC Butibori",
        distanceKm: 22.5,
        matchType: "Exact FAG 6205-2RSR",
        score: 0.79,
        replyTime: "9 min median",
        freshness: "Confirmed today",
      },
      {
        name: "MIHAN Automation & Drives",
        area: "MIHAN SEZ",
        distanceKm: 18.1,
        matchType: "Cross-ref (NSK 6205DDU)",
        score: 0.74,
        replyTime: "15 min median",
        freshness: "Confirmed 4 d ago",
      },
    ],
  },
  substitute: {
    label: "6206-2RS (Exact out of stock → Bearing Substitute)",
    query: "SKF 6206-2RS",
    normalised: "62062RS",
    summary:
      "When an exact bearing is unavailable, the rule-based ISO 15 bearing table checks bore, outer diameter, width, and seal compatibility—requiring technician approval before order acceptance.",
    comparison: {
      requested: "6206-2RS",
      candidate: "6206-ZZ",
      rows: [
        { label: "Bore (ID)", req: "30 mm", sub: "30 mm", status: "ok" as const },
        { label: "Outer Dia (OD)", req: "62 mm", sub: "62 mm", status: "ok" as const },
        { label: "Width", req: "16 mm", sub: "16 mm", status: "ok" as const },
        {
          label: "Seal type",
          req: "Rubber sealed (2RS)",
          sub: "Metal shield (ZZ)",
          status: "warn" as const,
        },
      ],
      warning:
        "Dimensions match (30 × 62 × 16 mm). Metal shield (ZZ) has less dust/moisture sealing than rubber seal (2RS) — technician sign-off required before order confirmation.",
    },
    wave1Suppliers: [
      {
        name: "Mahalaxmi Bearings",
        area: "MIDC Hingna",
        distanceKm: 3.1,
        matchType: "Rule-checked substitute: 6206-ZZ",
        score: 0.87,
        replyTime: "8 min median",
        freshness: "Confirmed 1 d ago",
      },
    ],
    widenedSuppliers: [
      {
        name: "Kalmeshwar Hardware & Tools",
        area: "MIDC Kalmeshwar",
        distanceKm: 28.4,
        matchType: "Exact SKF 6206-2RS",
        score: 0.72,
        replyTime: "19 min median",
        freshness: "Confirmed 6 d ago",
      },
    ],
  },
} as const;

const SCORE_WEIGHTS = [
  { label: "Text / Alias match", weight: "50%" },
  { label: "Distance", weight: "20%" },
  { label: "Stock freshness", weight: "10%" },
  { label: "Trust & rating", weight: "10%" },
  { label: "Reply speed", weight: "10%" },
] as const;

export function SmartMatchSimulator() {
  const [scenarioId, setScenarioId] = useState<ScenarioId>("crossref");
  const [waveMode, setWaveMode] = useState<WaveMode>("wave1");
  const [techApproved, setTechApproved] = useState(false);

  const scenario = SCENARIOS[scenarioId];
  const visibleSuppliers =
    waveMode === "wave1"
      ? scenario.wave1Suppliers
      : [...scenario.wave1Suppliers, ...scenario.widenedSuppliers];

  return (
    <section
      id="smart-match"
      className="border-b border-[var(--border)] bg-[var(--bg)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-bold tracking-[-0.02em] text-[var(--fg)] sm:text-4xl">
            How Smart Match finds stock before widening the net
          </h2>
          <p className="mt-3 text-base leading-7 text-[var(--muted)]">
            Requests first alert the five best-scoring local suppliers. If no
            one quotes in time, the background sweeper widens the radius across
            nearby MIDC zones automatically.
          </p>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          {/* Controls */}
          <div className="space-y-5 lg:col-span-5">
            <div className="rounded-[14px] border border-[var(--border)] bg-[var(--default)] p-5">
              <p className="text-sm font-semibold text-[var(--fg)]">
                1. Choose a part scenario
              </p>
              <div className="mt-3 space-y-2">
                {(Object.keys(SCENARIOS) as ScenarioId[]).map((key) => {
                  const active = scenarioId === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setScenarioId(key);
                        setTechApproved(false);
                      }}
                      className={`w-full rounded-[10px] border px-3.5 py-2.5 text-left text-sm transition-colors ${
                        active
                          ? "border-[var(--accent)] bg-[var(--surface)] font-semibold text-[var(--fg)]"
                          : "border-[var(--border)] bg-[var(--surface)]/60 text-[var(--muted)] hover:text-[var(--fg)]"
                      }`}
                    >
                      {SCENARIOS[key].label}
                    </button>
                  );
                })}
              </div>

              <p className="mt-5 text-sm font-semibold text-[var(--fg)]">
                2. Dispatch wave
              </p>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setWaveMode("wave1")}
                  className={`rounded-[10px] border px-3 py-2 text-xs font-semibold transition-colors ${
                    waveMode === "wave1"
                      ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg)]"
                  }`}
                >
                  Wave 1 · Top 5 nearby
                </button>
                <button
                  type="button"
                  onClick={() => setWaveMode("widened")}
                  className={`rounded-[10px] border px-3 py-2 text-xs font-semibold transition-colors ${
                    waveMode === "widened"
                      ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg)]"
                  }`}
                >
                  Auto-widen · Up to 150 km
                </button>
              </div>
              <p className="mt-3 text-xs leading-5 text-[var(--muted)]">
                {scenario.summary}
              </p>
            </div>

            <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5">
              <p className="text-sm font-semibold text-[var(--fg)]">
                Transparent rule-based ranking
              </p>
              <div className="mt-3 space-y-2">
                {SCORE_WEIGHTS.map((w) => (
                  <div
                    key={w.label}
                    className="flex items-center justify-between text-xs"
                  >
                    <span className="text-[var(--muted)]">{w.label}</span>
                    <span className="font-mono font-semibold text-[var(--fg)]">
                      {w.weight}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Results panel */}
          <div className="space-y-4 lg:col-span-7">
            <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
                <div className="flex items-center gap-2">
                  <Radar size={17} className="text-[var(--accent)]" />
                  <span className="text-sm font-semibold text-[var(--fg)]">
                    Query: {scenario.query}
                  </span>
                </div>
                <span className="rounded-[6px] border border-[var(--border)] bg-[var(--default)] px-2.5 py-1 font-mono text-xs text-[var(--muted)]">
                  Normalized: {scenario.normalised}
                </span>
              </div>

              <div className="mt-4 space-y-2.5">
                {visibleSuppliers.map((sup) => (
                  <div
                    key={sup.name}
                    className="flex flex-col justify-between gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--default)] p-3.5 sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-[var(--fg)]">
                          {sup.name}
                        </span>
                        <span className="rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted)]">
                          {sup.area} · {sup.distanceKm} km
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        {sup.matchType} · {sup.freshness} · {sup.replyTime}
                      </p>
                    </div>
                    <div className="shrink-0 font-mono text-xs font-semibold text-[var(--fg)]">
                      Score {sup.score.toFixed(2)}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {scenarioId === "substitute" ? (
              <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-[var(--fg)]">
                    Rule-checked bearing substitute comparison
                  </h3>
                  <span className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--border)] bg-[var(--success-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--success)]">
                    ISO 6200 series verified
                  </span>
                </div>

                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                        <th className="py-2 pr-3 font-medium">Spec</th>
                        <th className="py-2 pr-3 font-medium">
                          Required ({SCENARIOS.substitute.comparison.requested})
                        </th>
                        <th className="py-2 pr-3 font-medium">
                          Substitute ({SCENARIOS.substitute.comparison.candidate})
                        </th>
                        <th className="py-2 text-right font-medium">Check</th>
                      </tr>
                    </thead>
                    <tbody>
                      {SCENARIOS.substitute.comparison.rows.map((r) => (
                        <tr
                          key={r.label}
                          className="border-b border-[var(--border)] last:border-b-0"
                        >
                          <td className="py-2.5 pr-3 font-medium text-[var(--fg)]">
                            {r.label}
                          </td>
                          <td className="py-2.5 pr-3 text-[var(--muted)]">
                            {r.req}
                          </td>
                          <td className="py-2.5 pr-3 font-semibold text-[var(--fg)]">
                            {r.sub}
                          </td>
                          <td className="py-2.5 text-right">
                            {r.status === "ok" ? (
                              <Check
                                size={15}
                                className="inline text-[var(--success)]"
                              />
                            ) : (
                              <AlertCircle
                                size={15}
                                className="inline text-[var(--warning)]"
                              />
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 flex flex-col justify-between gap-3 rounded-[10px] border border-[var(--border)] bg-[var(--default)] p-3.5 sm:flex-row sm:items-center">
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert
                      size={16}
                      className="mt-0.5 shrink-0 text-[var(--warning)]"
                    />
                    <p className="text-xs leading-5 text-[var(--muted)]">
                      {SCENARIOS.substitute.comparison.warning}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTechApproved((v) => !v)}
                    className={`shrink-0 rounded-[8px] px-3.5 py-2 text-xs font-semibold transition-colors ${
                      techApproved
                        ? "border border-[var(--success)] bg-[var(--success-soft)] text-[var(--success)]"
                        : "bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
                    }`}
                  >
                    {techApproved ? (
                      <span className="inline-flex items-center gap-1.5">
                        <CheckCircle2 size={14} />
                        Approved by Maint. Eng.
                      </span>
                    ) : (
                      "Approve substitute"
                    )}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
