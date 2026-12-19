"use client";

import Image from "next/image";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { APP_FEATURE_SLIDES } from "@/config/media";

const AUTO_SCROLL_MS = 3500;

export function AppFeaturesCarousel() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const total = APP_FEATURE_SLIDES.length;
  const active = APP_FEATURE_SLIDES[index] ?? APP_FEATURE_SLIDES[0];

  useEffect(() => {
    if (paused) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      setIndex((i) => (i + 1) % total);
    }, AUTO_SCROLL_MS);

    return () => window.clearInterval(timer);
  }, [paused, total, index]);

  const prev = () => setIndex((i) => (i - 1 + total) % total);
  const next = () => setIndex((i) => (i + 1) % total);

  return (
    <section
      id="what-we-built"
      className="scroll-mt-16 border-b border-[var(--border)] bg-[var(--bg)] py-16 sm:py-24"
    >
      <div
        className="mx-auto max-w-6xl px-4 sm:px-6"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocusCapture={() => setPaused(true)}
        onBlurCapture={() => setPaused(false)}
      >
        <div className="max-w-2xl">
          <h2 className="text-2xl font-bold tracking-[-0.025em] text-[var(--fg)] sm:text-4xl">
            What we built in the Spare Setu mobile app
          </h2>
          <p className="mt-3 text-base leading-7 text-[var(--muted)]">
            Built for maintenance engineers, procurement officers, dealers, and
            repair shops across MIDC and MIHAN.
          </p>
        </div>

        <div className="mt-10 grid items-center gap-10 lg:grid-cols-12">
          {/* Left: Auto-scrolling app screenshot carousel */}
          <div className="flex flex-col items-center lg:col-span-5">
            <div className="w-full max-w-[320px] rounded-[24px] border border-[var(--border)] bg-[var(--default)] p-3">
              <div className="relative aspect-[1/2] w-full overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
                <Image
                  key={active.id}
                  src={active.imageSrc}
                  alt={active.imageAlt}
                  fill
                  sizes="320px"
                  className="object-contain"
                />
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 px-1">
                <button
                  type="button"
                  onClick={prev}
                  aria-label="Previous app screenshot"
                  className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] transition-colors hover:bg-[var(--bg)]"
                >
                  <ChevronLeft size={18} />
                </button>

                <div
                  className="flex items-center gap-1"
                  role="tablist"
                  aria-label="App feature slides"
                >
                  {APP_FEATURE_SLIDES.map((slide, i) => {
                    const selected = i === index;
                    return (
                      <button
                        key={slide.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        aria-label={`Show slide ${i + 1}`}
                        onClick={() => setIndex(i)}
                        className="flex h-10 min-w-[26px] items-center justify-center"
                      >
                        <span
                          className={`block h-2.5 rounded-full transition-all ${
                            selected
                              ? "w-6 bg-[var(--accent)]"
                              : "w-2.5 bg-[var(--border)]"
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={next}
                  aria-label="Next app screenshot"
                  className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] transition-colors hover:bg-[var(--bg)]"
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>
          </div>

          {/* Right: One bold statement per image */}
          <div className="space-y-3 lg:col-span-7">
            {APP_FEATURE_SLIDES.map((slide, i) => {
              const selected = i === index;
              return (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-current={selected ? "true" : undefined}
                  className={`flex w-full items-center justify-between gap-4 rounded-[14px] border p-5 text-left transition-colors ${
                    selected
                      ? "border-[var(--accent)] bg-[var(--default)]"
                      : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--default)]/60"
                  }`}
                >
                  <span
                    className={`text-base font-bold leading-6 sm:text-lg ${
                      selected ? "text-[var(--fg)]" : "text-[var(--muted)]"
                    }`}
                  >
                    {slide.headline}
                  </span>
                  <span
                    className={`shrink-0 rounded-[8px] border px-2.5 py-1 text-xs font-semibold ${
                      selected
                        ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                        : "border-[var(--border)] bg-[var(--default)] text-[var(--muted)]"
                    }`}
                  >
                    {i + 1} / {total}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
