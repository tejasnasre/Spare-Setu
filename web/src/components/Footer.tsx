import Image from "next/image";
import { SITE_LINKS } from "@/config/links";

export function Footer() {
  return (
    <footer className="border-t border-[var(--border)] bg-[var(--bg)] py-10">
      <div className="mx-auto flex max-w-6xl flex-col justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6">
        <div className="flex items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-[8px] border border-[var(--border)] bg-white">
            <Image
              src="/logo.jpg"
              alt="Spare Setu logo"
              width={32}
              height={32}
              className="h-full w-full object-cover"
            />
          </span>
          <div>
            <p className="text-sm font-semibold text-[var(--fg)]">
              Spare Setu (सेतु)
            </p>
            <p className="text-xs text-[var(--muted)]">
              Problem 2: The Missing Spare Part · MIDC & MIHAN industrial bridge
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-[var(--muted)]">
          <a
            href={SITE_LINKS.whatWeBuiltAnchor}
            className="hover:text-[var(--fg)]"
          >
            What We Built
          </a>
          <a href="#databridge" className="hover:text-[var(--fg)]">
            DataBridge
          </a>
          <a
            href={SITE_LINKS.demoVideoAnchor}
            className="hover:text-[var(--fg)]"
          >
            Demo Video
          </a>
          <a
            href={SITE_LINKS.downloadsAnchor}
            className="hover:text-[var(--fg)]"
          >
            App & .exe Downloads
          </a>
        </div>
      </div>
    </footer>
  );
}
