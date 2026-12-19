"use client";

import Image from "next/image";
import { Menu, Moon, Sun, X } from "lucide-react";
import { useState } from "react";
import { SITE_LINKS } from "@/config/links";
import { useTheme } from "@/components/ThemeProvider";

const ROUTES = [
  { label: "Problem", href: "#problem" },
  { label: "What We Built", href: SITE_LINKS.whatWeBuiltAnchor },
  { label: "DataBridge", href: "#databridge" },
  { label: "Demo Video", href: SITE_LINKS.demoVideoAnchor },
] as const;

export function Navbar({ overPhoto = false }: { overPhoto?: boolean }) {
  const { theme, toggleTheme } = useTheme();
  const [open, setOpen] = useState(false);

  const brandColor = overPhoto ? "text-white" : "text-[var(--fg)]";
  const subColor = overPhoto ? "text-white/75" : "text-[var(--muted)]";
  const linkColor = overPhoto
    ? "text-white/85 hover:text-white"
    : "text-[var(--muted)] hover:text-[var(--fg)]";
  const keepLinkColor = overPhoto
    ? "text-white underline decoration-[var(--accent)] decoration-2 underline-offset-4 hover:text-[#fbbf24]"
    : "text-[var(--fg)] underline decoration-[var(--accent)] decoration-2 underline-offset-4 hover:text-[var(--accent-hover)]";
  const controlSurface = overPhoto
    ? "border-white/25 bg-[#171717]/80 text-white hover:bg-[#262626]"
    : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] hover:bg-[var(--default)]";

  return (
    <nav
      aria-label="Primary navigation"
      data-ts-menu=""
      className="menu w-full justify-between"
    >
      <a
        href="#top"
        rel="home"
        data-ts-home=""
        className={`flex items-center gap-3 no-underline ${brandColor}`}
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[10px] border border-white/25 bg-white">
          <Image
            src="/logo.jpg"
            alt="Spare Setu logo"
            width={40}
            height={40}
            className="h-full w-full object-cover"
            priority
          />
        </span>
        <span className="flex items-baseline gap-2">
          <span className="text-xl font-bold tracking-[-0.025em] sm:text-2xl">
            Spare Setu
          </span>
          <span className={`text-xs font-medium ${subColor}`}>सेतु</span>
        </span>
      </a>

      <div className="hidden items-center gap-6 md:flex">
        {ROUTES.map((item) => (
          <a
            key={item.href}
            href={item.href}
            className={`text-[15px] font-medium underline-offset-4 transition-colors hover:underline ${linkColor}`}
          >
            {item.label}
          </a>
        ))}
        <a
          href={SITE_LINKS.downloadsAnchor}
          data-ts-keep=""
          className={`text-[15px] font-semibold transition-colors ${keepLinkColor}`}
        >
          App & .exe Downloads
        </a>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={
            theme === "light" ? "Switch to dark theme" : "Switch to light theme"
          }
          className={`flex h-9 w-9 items-center justify-center rounded-[10px] border transition-colors ${controlSurface}`}
        >
          {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
        </button>
      </div>

      <div className="flex items-center gap-2 md:hidden">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={
            theme === "light" ? "Switch to dark theme" : "Switch to light theme"
          }
          className={`flex h-10 w-10 items-center justify-center rounded-[10px] border ${controlSurface}`}
        >
          {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
        </button>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label="Menu"
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-[10px] border px-3 text-sm font-medium ${controlSurface}`}
        >
          <span>Menu</span>
          {open ? <X size={17} /> : <Menu size={17} />}
        </button>
      </div>

      {open ? (
        <div className="basis-full rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-3 text-[var(--fg)] md:hidden">
          <div className="flex flex-col gap-1">
            {ROUTES.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="rounded-[8px] px-3 py-2.5 text-base font-medium text-[var(--fg)] hover:bg-[var(--default)]"
              >
                {item.label}
              </a>
            ))}
            <a
              href={SITE_LINKS.downloadsAnchor}
              onClick={() => setOpen(false)}
              className="mt-1 rounded-[8px] bg-[var(--accent)] px-3 py-2.5 text-center text-base font-semibold text-[var(--accent-fg)]"
            >
              App & .exe Downloads
            </a>
          </div>
        </div>
      ) : null}
    </nav>
  );
}
