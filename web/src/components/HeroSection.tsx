"use client";

import Image from "next/image";
import { ArrowRight, Monitor, Play, Smartphone } from "lucide-react";
import { DownloadAction } from "@/components/DownloadAction";
import { Navbar } from "@/components/Navbar";
import { SITE_LINKS } from "@/config/links";

export function HeroSection() {
  return (
    <section
      id="top"
      className="relative isolate flex min-h-[min(92svh,820px)] flex-col overflow-hidden border-b border-[var(--border)] bg-[#0f0a1e] text-white"
    >
      {/* Full-bleed twilight industrial campus background */}
      <Image
        src="/hero-bg.jpg"
        alt="Industrial manufacturing cluster at dusk"
        fill
        priority
        sizes="100vw"
        className="-z-20 object-cover object-bottom"
      />
      {/* Directional contrast scrim preserving twilight skyline & glowing plant */}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-gradient-to-b from-[#0b0718]/80 via-[#0b0718]/45 to-[#0b0718]/80"
      />

      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-between px-4 pb-12 pt-5 sm:px-6 sm:pb-16 sm:pt-7 lg:pb-20">
        <Navbar overPhoto />

        <div className="mx-auto mt-10 max-w-3xl text-center sm:mt-14">
          <h1 className="text-balance text-3xl font-bold leading-[1.08] tracking-[-0.03em] text-white sm:text-5xl lg:text-6xl">
            Restart stopped factory lines in minutes
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-white/85 sm:text-lg">
            Connect maintenance teams in MIDC and MIHAN to nearby dealers,
            repair shops, and neighbouring plants—even when stock lives in messy
            Excel sheets.
          </p>
        </div>

        {/* 3 cards: 1) What We Built & Video CTA, 2) App Download, 3) DataBridge .exe Download */}
        <div className="mt-10 grid gap-4 sm:mt-12 md:grid-cols-3">
          {/* Card 1: CTA to What We Built & Video */}
          <div className="flex flex-col justify-between rounded-[14px] border border-white/15 bg-[#171717]/90 p-5 text-[#f5f5f5]">
            <div>
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-white/15 bg-[#262626] text-[#f59e0a]">
                  <Play size={18} />
                </span>
                <div>
                  <h2 className="text-base font-bold text-white">
                    What We Built & Video
                  </h2>
                  <p className="text-xs text-[#a3a3a3]">
                    Walkthrough · Snap & Speak · Smart Match
                  </p>
                </div>
              </div>
              <p className="mt-3.5 text-sm leading-6 text-[#d4d4d4]">
                Watch how a line-down request reaches nearby stock in seconds
                and review the mobile, API, and substitute features.
              </p>
            </div>

            <div className="mt-5 flex flex-col gap-2">
              <a href={SITE_LINKS.demoVideoAnchor} className="ts-button w-full">
                <Play size={16} />
                Watch Demo Video
              </a>
              <a
                href={SITE_LINKS.whatWeBuiltAnchor}
                className="inline-flex items-center justify-center gap-1.5 rounded-[10px] border border-white/15 bg-[#262626] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#333333]"
              >
                Explore What We Built
                <ArrowRight size={14} />
              </a>
            </div>
          </div>

          {/* Card 2: Mobile App Download */}
          <div className="flex flex-col justify-between rounded-[14px] border border-white/15 bg-[#171717]/90 p-5 text-[#f5f5f5]">
            <div>
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-white/15 bg-[#262626] text-[#f59e0a]">
                  <Smartphone size={18} />
                </span>
                <div>
                  <h2 className="text-base font-bold text-white">
                    Spare Setu App
                  </h2>
                  <p className="text-xs text-[#a3a3a3]">
                    Android 10+ · EN / मराठी / हिन्दी
                  </p>
                </div>
              </div>
              <p className="mt-3.5 text-sm leading-6 text-[#d4d4d4]">
                Raise line-down requests with photo or voice, scan registers
                with PP-OCRv6, and track verified deliveries with handover code.
              </p>
            </div>

            <div className="mt-5">
              <DownloadAction
                config={SITE_LINKS.appDownload}
                configKey="SITE_LINKS.appDownload.url"
                noteClassName="mt-2.5 rounded-[8px] border border-white/15 bg-[#262626] p-3 text-xs leading-5 text-[#d4d4d4]"
              />
            </div>
          </div>

          {/* Card 3: DataBridge .exe Download */}
          <div className="flex flex-col justify-between rounded-[14px] border border-white/15 bg-[#171717]/90 p-5 text-[#f5f5f5]">
            <div>
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-white/15 bg-[#262626] text-[#f59e0a]">
                  <Monitor size={18} />
                </span>
                <div>
                  <h2 className="text-base font-bold text-white">
                    DataBridge (.exe)
                  </h2>
                  <p className="text-xs text-[#a3a3a3]">
                    Windows 10 / 11 · .xlsx & .xlsm
                  </p>
                </div>
              </div>
              <p className="mt-3.5 text-sm leading-6 text-[#d4d4d4]">
                Map arbitrary spreadsheet columns, mint stable INV-000001 IDs in
                SQLite without SKU columns, and sync with backup protection.
              </p>
            </div>

            <div className="mt-5">
              <DownloadAction
                config={SITE_LINKS.dataBridgeDownload}
                configKey="SITE_LINKS.dataBridgeDownload.url"
                noteClassName="mt-2.5 rounded-[8px] border border-white/15 bg-[#262626] p-3 text-xs leading-5 text-[#d4d4d4]"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
