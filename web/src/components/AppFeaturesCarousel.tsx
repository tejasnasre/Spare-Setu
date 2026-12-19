"use client";

import Image from "next/image";
import { CheckCircle2, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { APP_FEATURE_SLIDES } from "@/config/media";

export function AppFeaturesCarousel() {
  const [index, setIndex] = useState(0);
  const total = APP_FEATURE_SLIDES.length;
  const active = APP_FEATURE_SLIDES[index] ?? APP_FEATURE_SLIDES[0];

  const prev = () => setIndex((i) => (i - 1 + total) % total);
  const next = () => setIndex((i) => (i + 1) % total);

  return (
    <section
      id="what-we-built"
      className="border-b border-[var(--border)] bg-[var(--bg)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-bold tracking-[-0.025em] text-[var(--fg)] sm:text-4xl">
            What we built in the Spare Setu mobile app
          </h2>
          <p className="mt-3 text-base leading-7 text-[var(--muted)]">
            Designed for maintenance engineers, procurement officers, dealers,
            and repair shops across MIDC and MIHAN.
          </p>
        </div>

        <div className="mt-10 grid items-start gap-10 lg:grid-cols-12">
          {/* Left: App screenshot carousel */}
          <div className="flex flex-col items-center lg:col-span-5">
            <div className="w-full max-w-[320px] rounded-[24px] border border-[var(--border)] bg-[var(--default)] p-3">
              <div className="relative aspect-[1/2] w-full overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)]">
                <Image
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
                  className="flex items-center gap-2"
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
                        aria-label={`Show ${slide.title}`}
                        onClick={() => setIndex(i)}
                        className="flex h-8 items-center justify-center px-0.5"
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

          {/* Right: Actual app features synced with carousel */}
          <div className="space-y-3 lg:col-span-7">
            {APP_FEATURE_SLIDES.map((slide, i) => {
              const selected = i === index;
              return (
                <div
                  key={slide.id}
                  className={`rounded-[14px] border transition-colors ${
                    selected
                      ? "border-[var(--accent)] bg-[var(--default)]"
                      : "border-[var(--border)] bg-[var(--surface)]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setIndex(i)}
                    aria-expanded={selected}
                    className="flex w-full items-start justify-between gap-4 p-5 text-left"
                  >
                    <div>
                      <h3 className="text-base font-bold text-[var(--fg)] sm:text-lg">
                        {slide.title}
                      </h3>
                      <p className="mt-1 text-xs font-medium text-[var(--muted)]">
                        {slide.subtitle}
                      </p>
                    </div>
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

                  {selected ? (
                    <div className="border-t border-[var(--border)] px-5 pb-5 pt-4">
                      <p className="text-sm leading-6 text-[var(--muted)]">
                        {slide.description}
                      </p>
                      <ul className="mt-3.5 space-y-2">
                        {slide.bullets.map((bullet) => (
                          <li
                            key={bullet}
                            className="flex items-start gap-2.5 text-sm"
                          >
                            <CheckCircle2
                              size={16}
                              className="mt-0.5 shrink-0 text-[var(--success-text)]"
                            />
                            <span className="min-w-0 break-words leading-6 text-[var(--fg)]">
                              {bullet}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
