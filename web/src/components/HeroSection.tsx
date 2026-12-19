"use client";

import Image from "next/image";
import { ArrowRight, Play } from "lucide-react";
import { DownloadAction } from "@/components/DownloadAction";
import { Navbar } from "@/components/Navbar";
import { getYouTubeThumbnailUrl, SITE_LINKS } from "@/config/links";

export function HeroSection() {
  const videoThumb =
    getYouTubeThumbnailUrl(SITE_LINKS.youtubeVideoUrl) ?? "/video-thumb.svg";

  return (
    <section
      id="top"
      className="relative isolate flex min-h-[min(94svh,860px)] flex-col overflow-hidden border-b border-[var(--border)] bg-[#0f0a1e] text-white"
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
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-gradient-to-b from-[#0b0718]/80 via-[#0b0718]/45 to-[#0b0718]/85"
      />

      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-between px-4 pb-12 pt-5 sm:px-6 sm:pb-16 sm:pt-7 lg:pb-20">
        <Navbar overPhoto />

        <div className="mx-auto mt-8 max-w-3xl text-center sm:mt-12">
          <h1 className="text-balance text-3xl font-bold leading-[1.08] tracking-[-0.03em] text-white sm:text-5xl lg:text-6xl">
            Restart stopped factory lines in minutes
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-white/85 sm:text-lg">
            Connect maintenance teams in MIDC and MIHAN to nearby dealers,
            repair shops, and neighbouring plants—even when stock lives in messy
            Excel sheets.
          </p>
        </div>

        {/* 3 CTA cards with thumbnails */}
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {/* Card 1: Video thumbnail + CTA to What We Built & Video */}
          <div className="flex flex-col justify-between overflow-hidden rounded-[14px] border border-white/15 bg-[#171717]/92 text-[#f5f5f5]">
            <div>
              <a
                href={SITE_LINKS.demoVideoAnchor}
                aria-label="Watch Spare Setu demo video"
                className="group relative block aspect-video w-full overflow-hidden border-b border-white/10 bg-[#262626]"
              >
                <Image
                  src={videoThumb}
                  alt="Spare Setu walkthrough video thumbnail"
                  fill
                  sizes="(max-width: 768px) 100vw, 33vw"
                  className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
                <span className="absolute inset-0 flex items-center justify-center bg-black/25 transition-colors group-hover:bg-black/15">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#f59e0a] text-black">
                    <Play size={20} fill="currentColor" />
                  </span>
                </span>
              </a>

              <div className="p-5 pb-0">
                <h2 className="text-base font-bold text-white">
                  What We Built & Video
                </h2>
                <p className="mt-1 text-xs text-[#a3a3a3]">
                  Walkthrough · Snap & Speak · Smart Match
                </p>
                <p className="mt-2.5 text-sm leading-6 text-[#d4d4d4]">
                  See how a line-down request reaches nearby stock in seconds
                  and explore every mobile and backend feature.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2 p-5">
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

          {/* Card 2: App logo thumbnail + App download */}
          <div className="flex flex-col justify-between overflow-hidden rounded-[14px] border border-white/15 bg-[#171717]/92 text-[#f5f5f5]">
            <div>
              <div className="relative flex aspect-video w-full items-center justify-center border-b border-white/10 bg-[#262626]">
                <span className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-[22px] border border-white/20 bg-white">
                  <Image
                    src="/logo.jpg"
                    alt="Spare Setu Android app icon"
                    width={96}
                    height={96}
                    className="h-full w-full object-cover"
                  />
                </span>
              </div>

              <div className="p-5 pb-0">
                <h2 className="text-base font-bold text-white">
                  Spare Setu Mobile App
                </h2>
                <p className="mt-1 text-xs text-[#a3a3a3]">
                  Android 10+ (APK) · English, मराठी, हिन्दी
                </p>
                <p className="mt-2.5 text-sm leading-6 text-[#d4d4d4]">
                  Raise line-down requests in under 60s with photo or voice,
                  scan registers with PP-OCRv6, and verify handover at the gate.
                </p>
              </div>
            </div>

            <div className="p-5">
              <DownloadAction
                config={SITE_LINKS.appDownload}
                configKey="SITE_LINKS.appDownload.url"
                noteClassName="mt-2.5 rounded-[8px] border border-white/15 bg-[#262626] p-3 text-xs leading-5 text-[#d4d4d4]"
              />
            </div>
          </div>

          {/* Card 3: DataBridge Excel thumbnail + .exe download */}
          <div className="flex flex-col justify-between overflow-hidden rounded-[14px] border border-white/15 bg-[#171717]/92 text-[#f5f5f5]">
            <div>
              <div className="relative aspect-video w-full overflow-hidden border-b border-white/10 bg-[#171717]">
                <Image
                  src="/databridge-thumb.svg"
                  alt="DataBridge Excel to SQLite inventory sync thumbnail"
                  fill
                  sizes="(max-width: 768px) 100vw, 33vw"
                  className="object-cover"
                />
              </div>

              <div className="p-5 pb-0">
                <h2 className="text-base font-bold text-white">
                  DataBridge (.exe)
                </h2>
                <p className="mt-1 text-xs text-[#a3a3a3]">
                  Windows 10 / 11 · .xlsx & .xlsm workbooks
                </p>
                <p className="mt-2.5 text-sm leading-6 text-[#d4d4d4]">
                  Map unstructured Excel columns, mint stable INV-000001 IDs in
                  SQLite without SKU columns, and sync safely with backups.
                </p>
              </div>
            </div>

            <div className="p-5">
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
