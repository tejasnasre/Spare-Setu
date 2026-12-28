"use client";

import Image from "next/image";
import { Menu, Moon, Sun, X } from "lucide-react";
import { useEffect, useState } from "react";
import { SITE_LINKS } from "@/config/links";
import { useTheme } from "@/components/ThemeProvider";

const NAV_ITEMS = [
  { id: "what-we-built", label: "What We Built", href: SITE_LINKS.whatWeBuiltAnchor },
  { id: "databridge", label: "DataBridge", href: "#databridge" },
  { id: "demo-video", label: "Demo Video", href: SITE_LINKS.demoVideoAnchor },
  { id: "downloads", label: "App & .exe Downloads", href: SITE_LINKS.downloadsAnchor },
] as const;

type NavSectionId = (typeof NAV_ITEMS)[number]["id"];

export function Navbar() {
  const { theme, toggleTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [activeId, setActiveId] = useState<NavSectionId | null>(null);
  const [overHero, setOverHero] = useState(true);

  useEffect(() => {
    const updateScrollState = () => {
      const heroEl = document.getElementById("top");
      const heroBottom = heroEl ? heroEl.getBoundingClientRect().bottom : 0;
      setOverHero(heroBottom > 80);

      // Sync active tab underline with the section currently aligned below the navbar
      const offset = 140;
      let current: NavSectionId | null = null;
      for (const item of NAV_ITEMS) {
        const el = document.getElementById(item.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= offset) {
          current = item.id;
        }
      }

      // If scrolled to the very bottom, highlight Downloads
      const nearBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 40;
      if (nearBottom) {
        current = "downloads";
      }
      setActiveId(current);
    };

    updateScrollState();
    window.addEventListener("scroll", updateScrollState, { passive: true });
    window.addEventListener("resize", updateScrollState, { passive: true });
    return () => {
      window.removeEventListener("scroll", updateScrollState);
      window.removeEventListener("resize", updateScrollState);
    };
  }, []);

  const headerSurface = overHero
    ? "border-white/10 bg-[#0b0718]/70 text-white backdrop-blur-md"
    : "border-[var(--border)] bg-[var(--bg)]/95 text-[var(--fg)] backdrop-blur-md";

  const subColor = overHero ? "text-white/75" : "text-[var(--muted)]";

  const controlSurface = overHero
    ? "border-white/25 bg-[#171717]/80 text-white hover:bg-[#262626]"
    : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] hover:bg-[var(--default)]";

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 border-b transition-colors duration-200 ${headerSurface}`}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <a
          href="#top"
          rel="home"
          onClick={() => {
            setActiveId(null);
            setOpen(false);
          }}
          className="flex items-center gap-3 no-underline"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-[10px] border border-white/25 bg-white">
            <Image
              src="/logo.jpg"
              alt="Spare Setu logo"
              width={36}
              height={36}
              className="h-full w-full object-cover"
              priority
            />
          </span>
          <span className="flex items-baseline gap-2 whitespace-nowrap">
            <span className="text-base font-bold tracking-[-0.025em] sm:text-xl">
              Spare Setu
            </span>
            <span className={`hidden text-xs font-medium sm:inline ${subColor}`}>
              सेतु
            </span>
          </span>
        </a>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-6 lg:flex"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeId === item.id;
            const inactiveColor = overHero
              ? "text-white/80 hover:text-white"
              : "text-[var(--muted)] hover:text-[var(--fg)]";
            const activeColor = overHero ? "text-white" : "text-[var(--fg)]";

            return (
              <a
                key={item.id}
                href={item.href}
                onClick={() => setActiveId(item.id)}
                aria-current={isActive ? "page" : undefined}
                className={`relative py-1.5 text-[15px] transition-colors ${
                  isActive
                    ? `font-semibold ${activeColor}`
                    : `font-medium ${inactiveColor}`
                }`}
              >
                {item.label}
                <span
                  aria-hidden="true"
                  className={`absolute inset-x-0 -bottom-0.5 h-[2px] rounded-full bg-[var(--accent)] transition-opacity duration-200 ${
                    isActive ? "opacity-100" : "opacity-0"
                  }`}
                />
              </a>
            );
          })}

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
        </nav>

        <div className="flex items-center gap-2 lg:hidden">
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
      </div>

      {open ? (
        <div className="border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-[var(--fg)] lg:hidden">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const isActive = activeId === item.id;
              return (
                <a
                  key={item.id}
                  href={item.href}
                  onClick={() => {
                    setActiveId(item.id);
                    setOpen(false);
                  }}
                  className={`flex items-center justify-between rounded-[8px] px-3 py-2.5 text-base font-medium ${
                    isActive
                      ? "border-l-2 border-[var(--accent)] bg-[var(--default)] font-semibold text-[var(--fg)]"
                      : "text-[var(--fg)] hover:bg-[var(--default)]"
                  }`}
                >
                  <span>{item.label}</span>
                </a>
              );
            })}
          </nav>
        </div>
      ) : null}
    </header>
  );
}
