import { ExternalLink, Play } from "lucide-react";
import { getYouTubeEmbedUrl, SITE_LINKS } from "@/config/links";

export function DemoVideoSection() {
  const embedUrl = getYouTubeEmbedUrl(SITE_LINKS.youtubeVideoUrl);

  return (
    <section
      id="demo-video"
      className="border-b border-[var(--border)] bg-[var(--default)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold tracking-[-0.02em] text-[var(--fg)] sm:text-4xl">
              Walkthrough video: Request to delivery & Excel sync
            </h2>
            <p className="mt-3 text-base leading-7 text-[var(--muted)]">
              Watch how a line-down request from a shop floor phone reaches
              nearby dealers and how DataBridge syncs an unstructured Excel
              workbook in under two minutes.
            </p>
          </div>
          {embedUrl ? (
            <a
              href={SITE_LINKS.youtubeVideoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-[var(--fg)] hover:text-[var(--accent)]"
            >
              Open on YouTube
              <ExternalLink size={14} />
            </a>
          ) : null}
        </div>

        <div className="mt-8 overflow-hidden rounded-[14px] border border-[var(--border)] bg-[var(--surface)]">
          {embedUrl ? (
            <div className="aspect-video w-full">
              <iframe
                src={embedUrl}
                title="Spare Setu and DataBridge product demonstration"
                className="h-full w-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
            </div>
          ) : (
            <div className="flex aspect-video w-full flex-col items-center justify-center bg-[var(--surface)] p-6 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--accent)] text-[var(--accent-fg)]">
                <Play size={24} />
              </span>
              <p className="mt-4 text-base font-semibold text-[var(--fg)]">
                YouTube demo video embed ready
              </p>
              <p className="mt-1.5 max-w-md text-sm text-[var(--muted)]">
                Add your YouTube video URL to{" "}
                <code className="rounded bg-[var(--default)] px-1.5 py-0.5 font-mono text-xs text-[var(--fg)]">
                  SITE_LINKS.youtubeVideoUrl
                </code>{" "}
                in{" "}
                <code className="rounded bg-[var(--default)] px-1.5 py-0.5 font-mono text-xs text-[var(--fg)]">
                  web/src/config/links.ts
                </code>{" "}
                to render the embedded player here.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
