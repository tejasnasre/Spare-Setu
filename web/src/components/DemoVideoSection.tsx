import { ExternalLink, MapPin, Play } from "lucide-react";
import { getYouTubeEmbedUrl, SITE_LINKS } from "@/config/links";

const ROLLOUT_AREAS = [
  {
    area: "MIDC Hingna (Pilot)",
    note: "10–15 factories + 5–8 dealers onboarded first with same-day KYB & DataBridge Excel sync.",
  },
  {
    area: "Butibori & MIHAN",
    note: "Flip industrial_area is_live flag—radius matching links neighbouring estates automatically.",
  },
  {
    area: "Kalmeshwar & outward",
    note: "Unmet requests turn into stock recommendations so local dealers stock high-demand spares.",
  },
] as const;

export function DemoVideoSection() {
  const embedUrl = getYouTubeEmbedUrl(SITE_LINKS.youtubeVideoUrl);

  return (
    <section id="demo-video" className="piece-7">
      <h2 className="heading text-[var(--fg)]">
        Walkthrough and MIDC rollout
      </h2>

      <div className="work space-y-6">
        <div className="overflow-hidden rounded-[14px] border border-[var(--border)] bg-[var(--surface)]">
          {embedUrl ? (
            <div>
              <div className="aspect-video w-full">
                <iframe
                  src={embedUrl}
                  title="Spare Setu and DataBridge demonstration video"
                  className="h-full w-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                />
              </div>
              <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--default)] px-4 py-2.5 text-xs">
                <span className="text-[var(--muted)]">
                  Spare Setu Mobile App + DataBridge Windows Demo
                </span>
                <a
                  href={SITE_LINKS.youtubeVideoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[var(--fg)] hover:text-[var(--accent-text)]"
                >
                  Open on YouTube
                  <ExternalLink size={13} />
                </a>
              </div>
            </div>
          ) : (
            <div className="flex aspect-video w-full flex-col items-center justify-center bg-[var(--default)] p-6 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--accent)] text-[var(--accent-fg)]">
                <Play size={24} />
              </span>
              <p className="mt-4 text-base font-semibold text-[var(--fg)]">
                YouTube demo video embed
              </p>
              <p className="mt-1.5 max-w-md text-sm text-[var(--muted)]">
                Set{" "}
                <code className="rounded bg-[var(--surface)] px-1.5 py-0.5 font-mono text-xs text-[var(--fg)]">
                  SITE_LINKS.youtubeVideoUrl
                </code>{" "}
                in{" "}
                <code className="rounded bg-[var(--surface)] px-1.5 py-0.5 font-mono text-xs text-[var(--fg)]">
                  web/src/config/links.ts
                </code>{" "}
                to embed your YouTube walkthrough here.
              </p>
            </div>
          )}
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {ROLLOUT_AREAS.map((r) => (
            <div
              key={r.area}
              className="rounded-[12px] border border-[var(--border)] bg-[var(--default)] p-4"
            >
              <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--fg)]">
                <MapPin
                  size={15}
                  className="shrink-0 text-[var(--accent-text)]"
                />
                {r.area}
              </div>
              <p className="mt-1.5 text-xs leading-5 text-[var(--muted)]">
                {r.note}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
