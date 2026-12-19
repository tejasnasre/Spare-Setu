"use client";

import { AlertCircle, Check, CheckCircle2, ShieldAlert } from "lucide-react";
import { useState } from "react";

const COMPARISON_ROWS = [
  { label: "Bore (ID)", req: "30 mm", sub: "30 mm", status: "ok" as const },
  { label: "Outer Dia (OD)", req: "62 mm", sub: "62 mm", status: "ok" as const },
  { label: "Width", req: "16 mm", sub: "16 mm", status: "ok" as const },
  {
    label: "Seal type",
    req: "Rubber sealed (2RS)",
    sub: "Metal shield (ZZ)",
    status: "warn" as const,
  },
] as const;

export function SubstituteSection() {
  const [approved, setApproved] = useState(false);

  return (
    <section id="substitutes" className="piece-5">
      <div className="work">
        <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
            <div>
              <h3 className="text-base font-semibold text-[var(--fg)]">
                Bearing Substitute Finder: 6206-2RS → 6206-ZZ
              </h3>
              <p className="text-xs text-[var(--muted)]">
                Rule-checked ISO 6000 / 6200 / 6300 dimension table
              </p>
            </div>
            <span className="rounded-[6px] border border-[var(--border)] bg-[var(--success-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--success-text)]">
              Rule-checked
            </span>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                  <th className="py-2 pr-3 font-medium">Dimension / Spec</th>
                  <th className="py-2 pr-3 font-medium">Required (6206-2RS)</th>
                  <th className="py-2 pr-3 font-medium">Substitute (6206-ZZ)</th>
                  <th className="py-2 text-right font-medium">Check</th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON_ROWS.map((row) => (
                  <tr
                    key={row.label}
                    className="border-b border-[var(--border)] last:border-b-0"
                  >
                    <td className="py-2.5 pr-3 font-medium text-[var(--fg)]">
                      {row.label}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3 text-[var(--muted)]">
                      {row.req}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3 font-semibold text-[var(--fg)]">
                      {row.sub}
                    </td>
                    <td className="py-2.5 text-right">
                      {row.status === "ok" ? (
                        <Check
                          size={15}
                          className="inline text-[var(--success-text)]"
                        />
                      ) : (
                        <AlertCircle
                          size={15}
                          className="inline text-[var(--warning-text)]"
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
                className="mt-0.5 shrink-0 text-[var(--warning-text)]"
              />
              <span className="break-words text-xs leading-5 text-[var(--muted)]">
                API blocks order acceptance (409 approval required) until
                maintenance or owner signs off.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setApproved((v) => !v)}
              className={`shrink-0 rounded-[8px] px-3.5 py-2 text-xs font-semibold transition-colors ${
                approved
                  ? "border border-[var(--success)] bg-[var(--success-soft)] text-[var(--success-text)]"
                  : "bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
              }`}
            >
              {approved ? (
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
      </div>

      {/* Caption shares the exact left edge with .work per .piece-5 */}
      <p className="context text-sm text-[var(--muted)]">
        When an exact bearing is out of stock locally, deterministic ISO
        dimension rules check bore, OD, width, and seal type—AI only explains
        already-verified facts, and technician sign-off is stored on the order
        record.
      </p>
    </section>
  );
}
