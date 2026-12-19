import { ExternalLink, Play } from "lucide-react";
import { getYouTubeEmbedUrl, SITE_LINKS } from "@/config/links";

export function DemoVideoSection() {
  const embedUrl = getYouTubeEmbedUrl(SITE_LINKS.youtubeVideoUrl);

  return (
    <section
      id="demo-video"
      className="scroll-mt-16 border-b border-[var(--border)] bg-[var(--bg)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">
        <h2 className="text-2xl font-bold tracking-[-0.025em] text-[var(--fg)] sm:text-4xl">
          Walkthrough video
        </h2>
        <p className="mx-auto mt-3 max-w-2xl text-base leading-7 text-[var(--muted)]">
          Watch how Spare Setu connects stopped factory lines to local stock
          and syncs spreadsheets through DataBridge.
        </p>

        <div className="mt-8 overflow-hidden rounded-[14px] border border-[var(--border)] bg-[var(--surface)] text-left">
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
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--default)] px-4 py-3 text-xs">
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
                to embed your video here.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
