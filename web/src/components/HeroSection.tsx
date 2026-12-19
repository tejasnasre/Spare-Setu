"use client";

import Image from "next/image";
import {
  ArrowRight,
  CheckCircle2,
  Download,
  MapPin,
  Play,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { useState } from "react";
import { SITE_LINKS } from "@/config/links";

const URGENCY_OPTIONS = [
  {
    id: "line_down",
    label: "Line down",
    radius: "30 km",
    expiry: "24 h",
    matches: [
      {
        seller: "Vidarbha Bearing House",
        area: "MIDC Hingna",
        distance: "2.4 km",
        part: "SKF 6205-2RSH (cross-ref match)",
        price: "₹420",
        eta: "35 min",
        verified: true,
      },
      {
        seller: "Nagpur Industrial Spares",
        area: "Wadi Link Rd",
        distance: "4.8 km",
        part: "FAG 6205-2RSR",
        price: "₹450",
        eta: "50 min",
        verified: true,
      },
    ],
  },
  {
    id: "urgent",
    label: "Urgent",
    radius: "25 km",
    expiry: "72 h",
    matches: [
      {
        seller: "Vidarbha Bearing House",
        area: "MIDC Hingna",
        distance: "2.4 km",
        part: "SKF 6205-2RSH (cross-ref match)",
        price: "₹420",
        eta: "45 min",
        verified: true,
      },
    ],
  },
  {
    id: "planned",
    label: "Planned",
    radius: "60 km",
    expiry: "14 d",
    matches: [
      {
        seller: "Vidarbha Bearing House",
        area: "MIDC Hingna",
        distance: "2.4 km",
        part: "SKF 6205-2RSH (cross-ref match)",
        price: "₹420",
        eta: "Same day",
        verified: true,
      },
      {
        seller: "Butibori Mill Stores",
        area: "MIDC Butibori",
        distance: "21.0 km",
        part: "FAG 6205-2RSR (bulk pack)",
        price: "₹395",
        eta: "4 h",
        verified: true,
      },
    ],
  },
] as const;

export function HeroSection() {
  const [selectedUrgency, setSelectedUrgency] = useState<string>("line_down");
  const current =
    URGENCY_OPTIONS.find((o) => o.id === selectedUrgency) ?? URGENCY_OPTIONS[0];

  return (
    <section
      id="top"
      className="border-b border-[var(--border)] bg-[var(--bg)] py-14 sm:py-20 lg:py-24"
    >
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:gap-10">
        <div className="lg:col-span-6">
          <div className="mb-6 flex items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[12px] border border-[var(--border)] bg-white">
              <Image
                src="/logo.jpg"
                alt="Spare Setu app icon"
                width={48}
                height={48}
                className="h-full w-full object-cover"
                priority
              />
            </span>
            <p className="text-sm font-medium text-[var(--muted)]">
              Built for MIDC Hingna, Butibori & MIHAN industrial clusters
            </p>
          </div>

          <h1 className="text-3xl font-bold leading-[1.15] tracking-[-0.03em] text-[var(--fg)] sm:text-5xl">
            Restart stopped factory lines in minutes, not days.
          </h1>

          <p className="mt-5 max-w-xl text-base leading-7 text-[var(--muted)] sm:text-lg">
            Spare Setu connects factory maintenance teams to nearby dealers,
            repair shops, and neighbouring stores holding the exact bearing,
            sensor, belt, or valve—even when their stock lives in messy Excel
            sheets.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <a
              href={SITE_LINKS.whatWeBuiltAnchor}
              className="inline-flex items-center gap-2 rounded-[10px] bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)]"
            >
              Explore What We Built
              <ArrowRight size={16} />
            </a>

            <a
              href={SITE_LINKS.demoVideoAnchor}
              className="inline-flex items-center gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-5 py-3 text-sm font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--default)]"
            >
              <Play size={15} />
              Watch Demo Video
            </a>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-[var(--border)] pt-5 text-sm">
            <a
              href={SITE_LINKS.downloadsAnchor}
              className="inline-flex items-center gap-1.5 font-medium text-[var(--fg)] hover:text-[var(--accent)]"
            >
              <Smartphone size={15} className="text-[var(--accent)]" />
              Download Mobile App
            </a>
            <a
              href={SITE_LINKS.downloadsAnchor}
              className="inline-flex items-center gap-1.5 font-medium text-[var(--fg)] hover:text-[var(--accent)]"
            >
              <Download size={15} className="text-[var(--accent)]" />
              Download DataBridge (.exe)
            </a>
          </div>
        </div>

        {/* Live HTML UI preview matching app/src/app/(tabs)/request.tsx */}
        <div className="lg:col-span-6">
          <div className="rounded-[14px] border border-[var(--border)] bg-[var(--default)] p-4 sm:p-6">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <div>
                <p className="text-sm font-semibold text-[var(--fg)]">
                  New Part Request
                </p>
                <p className="text-xs text-[var(--muted)]">
                  Example buyer screen · 1 required field
                </p>
              </div>
              <span className="rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs font-medium text-[var(--fg)]">
                Radius: {current.radius}
              </span>
            </div>

            <div className="mt-4 space-y-3">
              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-3.5">
                <div className="flex items-center justify-between text-xs text-[var(--muted)]">
                  <span>Part requested</span>
                  <span>Qty: 2 · Equivalent OK</span>
                </div>
                <p className="mt-1 text-base font-semibold text-[var(--fg)]">
                  Conveyor Drive Bearing — FAG 6205-2RSR
                </p>
                <p className="mt-1 font-mono text-xs text-[var(--muted)]">
                  Normalised PN: 62052RSR · Cross-ref: SKF 6205-2RSH
                </p>
              </div>

              <div>
                <p className="mb-2 text-xs font-medium text-[var(--muted)]">
                  Select urgency (sets alert radius & expiry):
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {URGENCY_OPTIONS.map((opt) => {
                    const active = opt.id === current.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSelectedUrgency(opt.id)}
                        className={`rounded-[10px] border px-3 py-2 text-left text-xs transition-colors ${
                          active
                            ? "border-[var(--accent)] bg-[var(--accent)] font-semibold text-[var(--accent-fg)]"
                            : "border-[var(--border)] bg-[var(--surface)] font-medium text-[var(--fg)] hover:bg-[var(--bg)]"
                        }`}
                      >
                        <div>{opt.label}</div>
                        <div
                          className={`mt-0.5 font-mono text-[11px] ${
                            active
                              ? "text-[var(--accent-fg)]/80"
                              : "text-[var(--muted)]"
                          }`}
                        >
                          {opt.radius} · {opt.expiry}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--fg)]">
                    Instant nearby stock ({current.matches.length})
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--success)]">
                    <CheckCircle2 size={13} />
                    Routed to top 5
                  </span>
                </div>

                <div className="mt-2.5 space-y-2">
                  {current.matches.map((m) => (
                    <div
                      key={m.seller}
                      className="flex items-center justify-between gap-3 rounded-[8px] border border-[var(--border)] bg-[var(--default)] px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-[var(--fg)]">
                            {m.seller}
                          </span>
                          {m.verified ? (
                            <ShieldCheck
                              size={14}
                              className="shrink-0 text-[var(--success)]"
                            />
                          ) : null}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[var(--muted)]">
                          <span className="inline-flex items-center gap-1">
                            <MapPin size={11} />
                            {m.area} ({m.distance})
                          </span>
                          <span>· {m.part}</span>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="text-sm font-bold text-[var(--fg)]">
                          {m.price}
                        </div>
                        <div className="text-xs font-medium text-[var(--accent)]">
                          ETA {m.eta}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
