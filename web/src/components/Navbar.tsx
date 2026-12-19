"use client";

import Image from "next/image";
import { Menu, Moon, Sun, X } from "lucide-react";
import { useState } from "react";
import { SITE_LINKS } from "@/config/links";
import { useTheme } from "@/components/ThemeProvider";

const NAV_ITEMS = [
  { label: "Problem", href: "#problem" },
  { label: "What We Built", href: SITE_LINKS.whatWeBuiltAnchor },
  { label: "DataBridge", href: "#databridge" },
  { label: "Demo Video", href: SITE_LINKS.demoVideoAnchor },
  { label: "Downloads", href: SITE_LINKS.downloadsAnchor },
] as const;

export function Navbar() {
  const { theme, toggleTheme } = useTheme();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <a
          href="#top"
          className="flex items-center gap-3 text-[var(--fg)] focus-visible:rounded-[10px]"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-[10px] border border-[var(--border)] bg-white">
            <Image
              src="/logo.jpg"
              alt="Spare Setu logo"
              width={36}
              height={36}
              className="h-full w-full object-cover"
              priority
            />
          </span>
          <span className="flex items-baseline gap-2">
            <span className="text-[17px] font-bold tracking-[-0.02em]">
              Spare Setu
            </span>
            <span className="hidden text-xs font-medium text-[var(--muted)] sm:inline">
              सेतु
            </span>
          </span>
        </a>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-6 md:flex"
        >
          {NAV_ITEMS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="text-[15px] font-medium text-[var(--muted)] transition-colors hover:text-[var(--fg)]"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={
              theme === "light" ? "Switch to dark theme" : "Switch to light theme"
            }
            className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] transition-colors hover:bg-[var(--default)]"
          >
            {theme === "light" ? <Moon size={17} /> : <Sun size={17} />}
          </button>

          <a
            href={SITE_LINKS.downloadsAnchor}
            className="hidden rounded-[10px] bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)] sm:inline-flex"
          >
            Get App & DataBridge
          </a>

          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label="Toggle navigation menu"
            className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] md:hidden"
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      {open ? (
        <div className="border-t border-[var(--border)] bg-[var(--bg)] px-4 py-3 md:hidden">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="rounded-[10px] px-3 py-2 text-[15px] font-medium text-[var(--fg)] hover:bg-[var(--default)]"
              >
                {item.label}
              </a>
            ))}
            <a
              href={SITE_LINKS.downloadsAnchor}
              onClick={() => setOpen(false)}
              className="mt-2 inline-flex items-center justify-center rounded-[10px] bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-fg)]"
            >
              Get App & DataBridge
            </a>
          </nav>
        </div>
      ) : null}
    </header>
  );
}
