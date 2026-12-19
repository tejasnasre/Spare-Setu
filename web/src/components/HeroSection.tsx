"use client";

import { ArrowRight, MapPin, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { SITE_LINKS } from "@/config/links";
import { Navbar } from "@/components/Navbar";

const URGENCY_LEVELS = [
  {
    id: "line_down",
    label: "Line down",
    radius: "30 km",
    seller: "Vidarbha Bearing House · MIDC Hingna",
    distance: "2.4 km",
    matchNote: "SKF 6205-2RSH in stock (cross-ref for FAG 6205-2RSR)",
    price: "₹420",
    eta: "35 min",
  },
  {
    id: "urgent",
    label: "Urgent",
    radius: "25 km",
    seller: "Nagpur Industrial Spares · Wadi",
    distance: "4.8 km",
    matchNote: "FAG 6205-2RSR exact stock confirmed",
    price: "₹450",
    eta: "50 min",
  },
  {
    id: "planned",
    label: "Planned",
    radius: "60 km",
    seller: "Butibori Mill Stores · MIDC Butibori",
    distance: "21.0 km",
    matchNote: "FAG 6205-2RSR store pack",
    price: "₹395",
    eta: "4 hours",
  },
] as const;

export function HeroSection() {
  const [urgencyId, setUrgencyId] = useState<string>("line_down");
  const active =
    URGENCY_LEVELS.find((u) => u.id === urgencyId) ?? URGENCY_LEVELS[0];

  return (
    <section id="top" className="ts-viewport border-b border-[var(--border)]">
      <Navbar />

      <h1 className="title text-[var(--fg)]">
        Restart stopped factory lines in minutes
      </h1>

      <p className="context">
        Connect maintenance teams to nearby dealers, repair shops, and
        neighbouring plants—even when stock lives in messy Excel sheets.
      </p>

      {/* Center one detail: large, readable working UI card */}
      <div className="work">
        <div className="rounded-[14px] border border-[var(--border)] bg-[var(--default)] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
            <p className="text-base font-semibold text-[var(--fg)]">
              Bearing FAG 6205-2RSR × 2 ({active.radius} alert)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {URGENCY_LEVELS.map((u) => {
                const selected = u.id === active.id;
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setUrgencyId(u.id)}
                    className={`rounded-[8px] border px-3 py-1.5 text-sm font-semibold transition-colors ${
                      selected
                        ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] hover:bg-[var(--bg)]"
                    }`}
                  >
                    {u.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-4 flex flex-col justify-between gap-4 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-4 sm:flex-row sm:items-center sm:p-5">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="text-base font-semibold text-[var(--fg)]">
                  {active.seller}
                </span>
                <ShieldCheck
                  size={16}
                  className="shrink-0 text-[var(--success-text)]"
                />
              </div>
              <p className="text-sm text-[var(--muted)]">{active.matchNote}</p>
              <p className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--fg)]">
                <MapPin size={14} className="text-[var(--accent-text)]" />
                {active.distance} away
              </p>
            </div>

            <div className="flex items-baseline justify-between gap-4 border-t border-[var(--border)] pt-3 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
              <span className="text-2xl font-bold text-[var(--fg)]">
                {active.price}
              </span>
              <span className="text-sm font-semibold text-[var(--accent-text)]">
                ETA {active.eta}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="action">
        <a href={SITE_LINKS.whatWeBuiltAnchor} className="ts-button">
          Explore What We Built
          <ArrowRight size={17} />
        </a>
      </div>
    </section>
  );
}
