import { escapeHtml } from "../lib/email";
import { LANDING_LINKS } from "./config";

/**
 * Extracts a safe YouTube embed URL from watch, short, or embed URLs.
 * Returns null if the configured URL still contains the placeholder ID.
 */
export function resolveYouTubeEmbedUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.includes("YOUR_VIDEO_ID")) return null;

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    let videoId = "";

    if (host === "youtu.be") {
      videoId = parsed.pathname.slice(1).split("/")[0] ?? "";
    } else if (host === "youtube.com" || host === "youtube-nocookie.com" || host === "m.youtube.com") {
      if (parsed.pathname === "/watch") {
        videoId = parsed.searchParams.get("v") ?? "";
      } else if (parsed.pathname.startsWith("/embed/")) {
        videoId = parsed.pathname.split("/embed/")[1]?.split("/")[0] ?? "";
      } else if (parsed.pathname.startsWith("/shorts/")) {
        videoId = parsed.pathname.split("/shorts/")[1]?.split("/")[0] ?? "";
      }
    }

    if (!/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) return null;
    return `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`;
  } catch {
    return null;
  }
}

export function renderLandingHtml(): string {
  const embedUrl = resolveYouTubeEmbedUrl(LANDING_LINKS.youtubeUrl);
  const appUrl = escapeHtml(LANDING_LINKS.appDownloadUrl);
  const appVer = escapeHtml(LANDING_LINKS.appVersion);
  const bridgeUrl = escapeHtml(LANDING_LINKS.dataBridgeDownloadUrl);
  const bridgeVer = escapeHtml(LANDING_LINKS.dataBridgeVersion);

  const videoBlock = embedUrl
    ? `<iframe
        class="video-frame"
        src="${escapeHtml(embedUrl)}"
        title="Spare Setu Product Walkthrough"
        loading="lazy"
        referrerpolicy="strict-origin-when-cross-origin"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowfullscreen
      ></iframe>`
    : `<div class="video-placeholder">
        <img src="/landing/images/hero-factory.jpg" alt="Factory engineer inspecting a stopped conveyor bearing" class="video-ph-bg" />
        <div class="video-ph-scrim"></div>
        <div class="video-ph-content">
          <div class="video-play-ring" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor">
              <path d="M8 5.14v14l11-7-11-7z"/>
            </svg>
          </div>
          <p class="video-ph-title">YouTube Walkthrough Ready</p>
          <p class="video-ph-desc">
            Paste your YouTube link in <code>backend/src/landing/config.ts</code> to play the embedded demo right here.
          </p>
          <a class="btn btn-primary" href="${escapeHtml(LANDING_LINKS.youtubeUrl)}" target="_blank" rel="noopener noreferrer">
            Open Video Link
          </a>
        </div>
      </div>`;

  return `<!doctype html>
<html lang="en" data-theme="light">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Spare Setu — Find Missing Industrial Spare Parts Nearby in Minutes</title>
  <meta
    name="description"
    content="Spare Setu bridges factories with stopped production lines to nearby factories, dealers, and repair shops — powered by Snap & Speak AI, Smart Match, Substitute Finder, and DataBridge."
  />
  <link rel="icon" type="image/jpeg" href="/landing/logo.jpg" />
  <script>
    (function () {
      try {
        var saved = localStorage.getItem("sparesetu_landing_theme");
        if (saved === "dark" || saved === "light") {
          document.documentElement.setAttribute("data-theme", saved);
        }
      } catch (e) {}
    })();
  </script>
  <style>
    @font-face {
      font-family: "Geist";
      src: url("/landing/fonts/Geist-Regular.ttf") format("truetype");
      font-weight: 400;
      font-style: normal;
      font-display: swap;
    }
    @font-face {
      font-family: "Geist";
      src: url("/landing/fonts/Geist-Medium.ttf") format("truetype");
      font-weight: 500;
      font-style: normal;
      font-display: swap;
    }
    @font-face {
      font-family: "Geist";
      src: url("/landing/fonts/Geist-SemiBold.ttf") format("truetype");
      font-weight: 600;
      font-style: normal;
      font-display: swap;
    }
    @font-face {
      font-family: "Geist";
      src: url("/landing/fonts/Geist-Bold.ttf") format("truetype");
      font-weight: 700;
      font-style: normal;
      font-display: swap;
    }
    @font-face {
      font-family: "Geist";
      src: url("/landing/fonts/Geist-ExtraBold.ttf") format("truetype");
      font-weight: 800;
      font-style: normal;
      font-display: swap;
    }

    /* "Amber Minimal" tokens from app/src/theme/colors.ts & tokens.ts + logo navy */
    :root,
    [data-theme="light"] {
      --bg: #ffffff;
      --surface: #ffffff;
      --subtle: #f9fafb;
      --fg: #262626;
      --muted: #6b7280;
      --accent: #f59e0a;
      --accent-hover: #df8d05;
      --accent-fg: #000000;
      --accent-tint: rgba(245, 158, 10, 0.1);
      --navy: #132a4f;
      --navy-tint: rgba(19, 42, 79, 0.08);
      --field-bg: #e5e7eb;
      --segment: #ffffff;
      --border: #e5e7eb;
      --success: #2dc08e;
      --success-tint: rgba(45, 192, 142, 0.12);
      --danger: #ef4445;
      --danger-tint: rgba(239, 68, 69, 0.1);
      --warning: #dbb155;
    }

    [data-theme="dark"] {
      --bg: #171717;
      --surface: #262626;
      --subtle: #1f1f1f;
      --fg: #e5e5e5;
      --muted: #a3a3a3;
      --accent: #f59e0a;
      --accent-hover: #fbbf24;
      --accent-fg: #000000;
      --accent-tint: rgba(245, 158, 10, 0.15);
      --navy: #93c5fd;
      --navy-tint: rgba(147, 197, 253, 0.12);
      --field-bg: #404040;
      --segment: #262626;
      --border: #404040;
      --success: #00b67f;
      --success-tint: rgba(0, 182, 127, 0.15);
      --danger: #ef4445;
      --danger-tint: rgba(239, 68, 69, 0.14);
      --warning: #d0a92d;
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    html {
      scroll-behavior: smooth;
    }

    body {
      font-family: "Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background-color: var(--bg);
      color: var(--fg);
      font-size: 16px;
      line-height: 1.55;
      -webkit-font-smoothing: antialiased;
    }

    a {
      color: inherit;
      text-decoration: none;
    }

    img {
      display: block;
      max-width: 100%;
    }

    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 0.86em;
      background: var(--subtle);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 2px 6px;
    }

    .container {
      width: 100%;
      max-width: 1160px;
      margin: 0 auto;
      padding: 0 20px;
    }

    /* Flat 1px-bordered surfaces per docs/design-system.md (no box-shadow) */
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 24px;
    }

    .card-subtle {
      background: var(--subtle);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 24px;
    }

    /* Header */
    .site-header {
      position: sticky;
      top: 0;
      z-index: 40;
      background: var(--bg);
      border-bottom: 1px solid var(--border);
    }

    .header-inner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      height: 68px;
    }

    .brand {
      display: inline-flex;
      align-items: center;
      gap: 12px;
      font-weight: 700;
      font-size: 18px;
      letter-spacing: -0.02em;
    }

    .brand-logo {
      width: 40px;
      height: 40px;
      border-radius: 10px;
      border: 1px solid var(--border);
      object-fit: cover;
      background: #ffffff;
    }

    .brand-sub {
      font-size: 12px;
      font-weight: 500;
      color: var(--muted);
      display: block;
      line-height: 1.1;
    }

    .nav-links {
      display: flex;
      align-items: center;
      gap: 22px;
      font-size: 14px;
      font-weight: 500;
      color: var(--muted);
    }

    .nav-links a {
      padding: 6px 2px;
      border-bottom: 2px solid transparent;
      transition: color 0.15s ease, border-color 0.15s ease;
    }

    .nav-links a:hover,
    .nav-links a.active {
      color: var(--fg);
      border-bottom-color: var(--accent);
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .lang-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 10px;
      border-radius: 9999px;
      border: 1px solid var(--border);
      background: var(--subtle);
      font-size: 12px;
      font-weight: 600;
      color: var(--fg);
    }

    .theme-toggle {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      height: 36px;
      padding: 0 12px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--fg);
      font-family: inherit;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
    }

    .theme-toggle:hover {
      border-color: var(--accent);
    }

    /* Buttons */
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 12px 20px;
      border-radius: 10px;
      font-family: inherit;
      font-size: 15px;
      font-weight: 600;
      cursor: pointer;
      border: 1px solid transparent;
      transition: border-color 0.15s ease, background-color 0.15s ease, transform 0.12s ease;
    }

    .btn:active {
      transform: scale(0.98);
    }

    .btn-primary {
      background: var(--accent);
      color: var(--accent-fg);
      border-color: var(--accent);
    }

    .btn-primary:hover {
      background: var(--accent-hover);
      border-color: var(--accent-hover);
    }

    .btn-secondary {
      background: var(--surface);
      color: var(--fg);
      border-color: var(--border);
    }

    .btn-secondary:hover {
      border-color: var(--accent);
    }

    /* Badges */
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 12px;
      border-radius: 9999px;
      font-size: 12px;
      font-weight: 600;
      border: 1px solid var(--border);
      background: var(--subtle);
      color: var(--fg);
    }

    .badge-amber {
      background: var(--accent-tint);
      border-color: rgba(245, 158, 10, 0.35);
      color: var(--fg);
    }

    .badge-navy {
      background: var(--navy-tint);
      border-color: rgba(19, 42, 79, 0.25);
      color: var(--navy);
    }

    .badge-success {
      background: var(--success-tint);
      border-color: rgba(45, 192, 142, 0.35);
      color: var(--success);
    }

    .badge-danger {
      background: var(--danger-tint);
      border-color: rgba(239, 68, 69, 0.35);
      color: var(--danger);
    }

    /* SECTION 1: HERO */
    .hero {
      padding: 48px 0 56px;
      border-bottom: 1px solid var(--border);
    }

    .hero-grid {
      display: grid;
      grid-template-columns: 1.08fr 0.92fr;
      gap: 32px;
      align-items: center;
    }

    .hero h1 {
      font-size: clamp(32px, 4.3vw, 48px);
      line-height: 1.08;
      letter-spacing: -0.03em;
      font-weight: 800;
      margin: 16px 0;
    }

    .hero h1 span {
      color: var(--accent);
    }

    .hero-lead {
      font-size: 17px;
      line-height: 1.6;
      color: var(--muted);
      max-width: 58ch;
      margin-bottom: 24px;
    }

    .hero-cta-row {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      margin-bottom: 24px;
    }

    /* Interactive Hero Live-Match Bar (Zoho-style interactive teaser) */
    .hero-sim {
      background: var(--subtle);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 16px;
      margin-bottom: 18px;
    }

    .hero-sim-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 10px;
      font-size: 12px;
      font-weight: 600;
      color: var(--muted);
    }

    .chip-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 12px;
    }

    .chip-btn {
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      padding: 6px 12px;
      border-radius: 9999px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--fg);
      cursor: pointer;
      transition: border-color 0.15s ease, background-color 0.15s ease;
    }

    .chip-btn:hover {
      border-color: var(--accent);
    }

    .chip-btn[aria-pressed="true"] {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-fg);
    }

    .hero-sim-result {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 10px;
      background: var(--surface);
      border: 1px solid var(--border);
      font-size: 13px;
    }

    .hero-visual-card {
      background: var(--subtle);
      border: 1px solid var(--border);
      border-radius: 20px;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .hero-photo-wrap {
      position: relative;
      border-radius: 14px;
      overflow: hidden;
      border: 1px solid var(--border);
      aspect-ratio: 16 / 10;
      background: var(--surface);
    }

    .hero-photo {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .hero-photo-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 14px;
      border-radius: 12px;
      background: var(--surface);
      border: 1px solid var(--border);
    }

    .hero-logo-mini {
      width: 44px;
      height: 44px;
      border-radius: 10px;
      border: 1px solid var(--border);
      object-fit: cover;
      background: #ffffff;
      flex-shrink: 0;
    }

    .stat-grid-3 {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
    }

    .stat-box {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 12px;
    }

    .stat-value {
      font-size: 17px;
      font-weight: 700;
      letter-spacing: -0.02em;
    }

    .stat-label {
      font-size: 11px;
      color: var(--muted);
      margin-top: 2px;
      line-height: 1.3;
    }

    /* Sections */
    .section {
      padding: 64px 0;
      border-bottom: 1px solid var(--border);
    }

    .section-header {
      max-width: 700px;
      margin-bottom: 28px;
    }

    .section-header h2 {
      font-size: clamp(24px, 3vw, 34px);
      line-height: 1.18;
      letter-spacing: -0.025em;
      font-weight: 700;
      margin: 10px 0 12px;
    }

    .section-header p {
      color: var(--muted);
      font-size: 16px;
    }

    .grid-3 {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 16px;
    }

    .grid-2 {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 16px;
    }

    .grid-4 {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 16px;
    }

    /* SECTION 2: VIDEO + DOWNLOADS IMMEDIATELY NEXT AFTER VIDEO CARD */
    .video-shell {
      border: 1px solid var(--border);
      border-radius: 18px;
      background: var(--subtle);
      padding: 12px;
      margin-bottom: 24px;
    }

    .video-aspect {
      position: relative;
      width: 100%;
      padding-top: 56.25%;
      border-radius: 12px;
      overflow: hidden;
      border: 1px solid var(--border);
      background: var(--surface);
    }

    .video-frame,
    .video-placeholder {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      border: 0;
    }

    .video-placeholder {
      display: flex;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 24px;
    }

    .video-ph-bg {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      opacity: 0.25;
    }

    .video-ph-scrim {
      position: absolute;
      inset: 0;
      background: linear-gradient(180deg, rgba(19, 42, 79, 0.45), rgba(23, 23, 23, 0.72));
    }

    .video-ph-content {
      position: relative;
      z-index: 2;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      color: #ffffff;
      max-width: 52ch;
    }

    .video-play-ring {
      width: 68px;
      height: 68px;
      border-radius: 9999px;
      background: var(--accent);
      color: var(--accent-fg);
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .video-ph-title {
      font-size: 20px;
      font-weight: 700;
    }

    .video-ph-desc {
      font-size: 14px;
      color: #e5e5e5;
    }

    .video-ph-desc code {
      background: rgba(23, 23, 23, 0.75);
      border-color: rgba(255, 255, 255, 0.25);
      color: #ffffff;
    }

    .downloads-strip-label {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 14px;
    }

    .download-card {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 18px;
    }

    .download-card-head {
      display: flex;
      align-items: center;
      gap: 16px;
    }

    .download-thumb {
      width: 84px;
      height: 64px;
      border-radius: 10px;
      border: 1px solid var(--border);
      object-fit: cover;
      flex-shrink: 0;
    }

    .download-footer {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-top: 14px;
      border-top: 1px solid var(--border);
    }

    /* Problem Photo Gallery + Cards */
    .photo-card {
      padding: 0;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }

    .photo-card-img {
      width: 100%;
      aspect-ratio: 16 / 9;
      object-fit: cover;
      border-bottom: 1px solid var(--border);
    }

    .photo-card-body {
      padding: 20px 22px;
    }

    .photo-card-body h3 {
      font-size: 18px;
      font-weight: 600;
      margin-bottom: 8px;
    }

    .photo-card-body p {
      font-size: 14px;
      color: var(--muted);
    }

    /* SECTION 4: ZOHO-STYLE INTERACTIVE MODULE EXPLORER */
    .explorer-grid {
      display: grid;
      grid-template-columns: 330px 1fr;
      gap: 20px;
      align-items: stretch;
    }

    .explorer-rail {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .rail-item {
      width: 100%;
      text-align: left;
      font-family: inherit;
      padding: 14px 16px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--fg);
      cursor: pointer;
      display: flex;
      align-items: flex-start;
      gap: 12px;
      transition: border-color 0.15s ease, background-color 0.15s ease;
    }

    .rail-item:hover {
      border-color: var(--accent);
    }

    .rail-item[aria-selected="true"] {
      background: var(--accent-tint);
      border-color: var(--accent);
    }

    .rail-num {
      flex-shrink: 0;
      width: 26px;
      height: 26px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--subtle);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 12px;
      font-weight: 700;
      color: var(--fg);
    }

    .rail-item[aria-selected="true"] .rail-num {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-fg);
    }

    .rail-title {
      font-size: 14px;
      font-weight: 700;
      display: block;
      margin-bottom: 2px;
    }

    .rail-sub {
      font-size: 12px;
      color: var(--muted);
      display: block;
      line-height: 1.4;
    }

    .explorer-stage {
      background: var(--subtle);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 24px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }

    .stage-panel {
      display: none;
    }

    .stage-panel.active {
      display: block;
    }

    .stage-split {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 20px;
      align-items: center;
    }

    .stage-media {
      border-radius: 12px;
      border: 1px solid var(--border);
      overflow: hidden;
      background: var(--surface);
    }

    .stage-media img {
      width: 100%;
      aspect-ratio: 4 / 3;
      object-fit: cover;
    }

    .stage-media-caption {
      padding: 10px 12px;
      border-top: 1px solid var(--border);
      font-size: 12px;
      color: var(--muted);
      display: flex;
      justify-content: space-between;
      gap: 8px;
    }

    .feature-list {
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-top: 14px;
    }

    .feature-list li {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      font-size: 14px;
      color: var(--muted);
    }

    .feature-list strong {
      color: var(--fg);
    }

    .check-dot {
      flex-shrink: 0;
      width: 18px;
      height: 18px;
      border-radius: 9999px;
      background: var(--success-tint);
      color: var(--success);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-top: 2px;
      font-size: 11px;
      font-weight: 700;
    }

    /* Interactive widgets inside Explorer Stages */
    .sandbox-box {
      margin-top: 14px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 14px;
    }

    .sandbox-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 10px;
      font-size: 12px;
      font-weight: 600;
    }

    .mini-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
    }

    .mini-table th,
    .mini-table td {
      text-align: left;
      padding: 8px 8px;
      border-bottom: 1px solid var(--border);
    }

    .mini-table th {
      color: var(--muted);
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .mini-table tr:last-child td {
      border-bottom: none;
    }

    /* Score bars for Smart Match simulator */
    .score-row {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 12px;
      margin-top: 8px;
    }

    .score-label {
      width: 108px;
      color: var(--muted);
      flex-shrink: 0;
    }

    .score-track {
      flex: 1;
      height: 8px;
      border-radius: 9999px;
      background: var(--field-bg);
      overflow: hidden;
    }

    .score-fill {
      height: 100%;
      border-radius: 9999px;
      background: var(--accent);
    }

    /* Cluster interactive selector */
    .cluster-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-bottom: 20px;
    }

    .cluster-btn {
      font-family: inherit;
      padding: 10px 16px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--fg);
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }

    .cluster-btn[aria-selected="true"] {
      border-color: var(--accent);
      background: var(--accent-tint);
    }

    .cluster-detail {
      display: none;
    }

    .cluster-detail.active {
      display: grid;
      grid-template-columns: 1.2fr 0.8fr;
      gap: 20px;
      align-items: center;
    }

    /* FAQ Accordion */
    .faq-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
      max-width: 820px;
    }

    .faq-item {
      border: 1px solid var(--border);
      border-radius: 12px;
      background: var(--surface);
      overflow: hidden;
    }

    .faq-q {
      width: 100%;
      text-align: left;
      padding: 16px 18px;
      border: 0;
      background: transparent;
      color: var(--fg);
      font-family: inherit;
      font-size: 15px;
      font-weight: 600;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .faq-a {
      display: none;
      padding: 0 18px 16px;
      font-size: 14px;
      color: var(--muted);
      border-top: 1px solid var(--border);
      padding-top: 12px;
    }

    .faq-item.open .faq-a {
      display: block;
    }

    /* Footer */
    .site-footer {
      padding: 32px 0;
      font-size: 13px;
      color: var(--muted);
    }

    .footer-inner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }

    .footer-links {
      display: flex;
      flex-wrap: wrap;
      gap: 20px;
    }

    .footer-links a:hover {
      color: var(--fg);
    }

    /* Reveal animation */
    .reveal {
      opacity: 1;
      transform: translateY(0);
      transition: opacity 0.35s ease, transform 0.35s ease;
    }

    @media (prefers-reduced-motion: reduce) {
      html { scroll-behavior: auto; }
      .reveal { transition: none; }
    }

    @media (max-width: 960px) {
      .hero-grid,
      .explorer-grid,
      .stage-split,
      .cluster-detail.active,
      .grid-3,
      .grid-4,
      .grid-2 {
        grid-template-columns: 1fr;
      }
      .nav-links {
        display: none;
      }
      .stat-grid-3 {
        grid-template-columns: 1fr;
      }
    }
  </style>
</head>
<body>
  <header class="site-header">
    <div class="container header-inner">
      <a href="#top" class="brand">
        <img src="/landing/logo.jpg" alt="Spare Setu logo" class="brand-logo" />
        <span>
          Spare Setu
          <span class="brand-sub">सेतु · Industrial Spare Bridge</span>
        </span>
      </a>

      <nav class="nav-links" aria-label="Primary navigation">
        <a href="#demo-video">Video &amp; Downloads</a>
        <a href="#problem">The Problem</a>
        <a href="#what-we-built">What We Built</a>
        <a href="#rollout">MIDC Rollout</a>
      </nav>

      <div class="header-actions">
        <span class="lang-pill" title="Mobile app supports English, Hindi, and Marathi">EN • हिं • म</span>
        <button id="themeToggle" class="theme-toggle" type="button" aria-label="Toggle color theme">
          <span id="themeIcon" aria-hidden="true">☾</span>
          <span id="themeLabel">Dark mode</span>
        </button>
      </div>
    </div>
  </header>

  <main id="top">
    <!-- SECTION 1: HERO -->
    <section class="hero">
      <div class="container hero-grid">
        <div>
          <span class="badge badge-amber">Problem 2: The Missing Spare Part · MIDC &amp; MIHAN</span>
          <h1>
            A missing bearing shouldn't stop your <span>entire factory line.</span>
          </h1>
          <p class="hero-lead">
            When a bearing, sensor, belt, or valve stops production, the replacement is often sitting unused a few
            kilometres away in a neighbouring factory's store, local dealer, or repair shop. Spare Setu finds it in
            minutes—even when shop records live on paper or messy spreadsheets.
          </p>

          <!-- Interactive Zoho-style Live Breakdown Tester -->
          <div class="hero-sim" aria-label="Interactive nearby spare match preview">
            <div class="hero-sim-top">
              <span>Try clicking a stopped-line part:</span>
              <span class="badge badge-danger" style="padding: 2px 8px; font-size: 11px;">Line Down Simulator</span>
            </div>
            <div class="chip-row" role="group" aria-label="Select spare part">
              <button class="chip-btn" type="button" aria-pressed="true" data-part="bearing">6205-2RS Bearing</button>
              <button class="chip-btn" type="button" aria-pressed="false" data-part="sensor">M12 Proximity Sensor</button>
              <button class="chip-btn" type="button" aria-pressed="false" data-part="belt">B52 V-Belt</button>
              <button class="chip-btn" type="button" aria-pressed="false" data-part="valve">1" Brass Ball Valve</button>
            </div>
            <div class="hero-sim-result" id="heroSimOutput">
              <div>
                <strong>3 verified matches within 6.4 km</strong> (MIDC Hingna)
                <div style="font-size: 12px; color: var(--muted);">SKF 6205-2RSH + ISO 15 FAG substitute available</div>
              </div>
              <span class="badge badge-success">ETA ~25 min</span>
            </div>
          </div>

          <!-- 2 Hero Links -->
          <div class="hero-cta-row">
            <a href="#what-we-built" class="btn btn-primary">
              What We Built
              <span aria-hidden="true">→</span>
            </a>
            <a href="#demo-video" class="btn btn-secondary">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M8 5.14v14l11-7-11-7z"/>
              </svg>
              Watch Video
            </a>
          </div>
        </div>

        <aside class="hero-visual-card" aria-label="Factory floor showcase">
          <div class="hero-photo-wrap">
            <img
              src="/landing/images/hero-factory.jpg"
              alt="Maintenance engineer inspecting a conveyor ball bearing with smartphone on the shop floor"
              class="hero-photo"
            />
          </div>

          <div class="hero-photo-bar">
            <div style="display: flex; align-items: center; gap: 12px;">
              <img src="/landing/logo.jpg" alt="Spare Setu icon" class="hero-logo-mini" />
              <div>
                <div style="font-size: 15px; font-weight: 700;">Spare Setu Ecosystem</div>
                <div style="font-size: 12px; color: var(--muted);">Mobile App + Smart Match + DataBridge (.exe)</div>
              </div>
            </div>
            <span class="badge badge-navy">MIDC Ready</span>
          </div>

          <div class="stat-grid-3">
            <div class="stat-box">
              <div class="stat-value">&lt; 60 sec</div>
              <div class="stat-label">Photo/voice request via Snap &amp; Speak AI</div>
            </div>
            <div class="stat-box">
              <div class="stat-value">Top 5 → 150 km</div>
              <div class="stat-label">Wave routing with auto-widen</div>
            </div>
            <div class="stat-box">
              <div class="stat-value">Paper &amp; Excel</div>
              <div class="stat-label">OCR + DataBridge spreadsheet sync</div>
            </div>
          </div>
        </aside>
      </div>
    </section>

    <!-- SECTION 2: VIDEO CARD + DOWNLOAD CTAS IMMEDIATELY NEXT AFTER VIDEO -->
    <section id="demo-video" class="section">
      <div class="container">
        <div class="section-header">
          <span class="badge badge-amber">Product Demo &amp; Downloads</span>
          <h2>See Spare Setu in action, then grab the App &amp; DataBridge</h2>
          <p>
            Watch how a stopped factory posts a photo/voice request, matches stock synced from a dealer's spreadsheet
            via DataBridge, approves a verified substitute, and completes handover—then download both tools right below.
          </p>
        </div>

        <!-- Video Card -->
        <div class="video-shell">
          <div class="video-aspect">
            ${videoBlock}
          </div>
        </div>

        <!-- Downloads CTA moved directly into Section 2 right after the video card -->
        <div id="downloads" class="downloads-strip-label">
          <div>
            <span class="badge badge-navy">Ready to Try</span>
            <h3 style="font-size: 22px; font-weight: 700; margin-top: 8px;">Download Mobile App &amp; DataBridge (.exe)</h3>
          </div>
          <span style="font-size: 13px; color: var(--muted);">Built for shop-floor phones and store-room Windows PCs</span>
        </div>

        <div class="grid-2">
          <article class="card download-card">
            <div class="download-card-head">
              <img src="/landing/images/mobile-snap-ai.jpg" alt="Spare Setu mobile app on Android next to 6205 bearing" class="download-thumb" />
              <div>
                <span class="badge badge-navy">Mobile App</span>
                <h3 style="font-size: 20px; font-weight: 700; margin-top: 6px;">Spare Setu for Android</h3>
              </div>
            </div>
            <p style="font-size: 14px; color: var(--muted);">
              Raise line-down requests in English, Hindi, or Marathi, scan bearing boxes &amp; paper registers,
              compare quotes by ETA, approve verified substitutes, and track live delivery.
            </p>
            <div class="download-footer">
              <span style="font-size: 13px; color: var(--muted); font-weight: 500;">${appVer}</span>
              <a class="btn btn-primary" href="${appUrl}" target="_blank" rel="noopener noreferrer">
                Download Mobile App
                <span aria-hidden="true">↓</span>
              </a>
            </div>
          </article>

          <article class="card download-card">
            <div class="download-card-head">
              <img src="/landing/images/databridge-sync.jpg" alt="DataBridge Windows desktop app syncing Excel sheet" class="download-thumb" />
              <div>
                <span class="badge badge-amber">Desktop Excel Sync</span>
                <h3 style="font-size: 20px; font-weight: 700; margin-top: 6px;">DataBridge for Windows (.exe)</h3>
              </div>
            </div>
            <p style="font-size: 14px; color: var(--muted);">
              Turn existing Tally or Excel stock sheets (<code>.xlsx</code> / <code>.xlsm</code>) into live Spare Setu
              inventory—auto-mapping arbitrary columns even without SKU IDs.
            </p>
            <div class="download-footer">
              <span style="font-size: 13px; color: var(--muted); font-weight: 500;">${bridgeVer}</span>
              <a class="btn btn-primary" href="${bridgeUrl}" target="_blank" rel="noopener noreferrer">
                Download DataBridge (.exe)
                <span aria-hidden="true">↓</span>
              </a>
            </div>
          </article>
        </div>
      </div>
    </section>

    <!-- SECTION 3: THE PROBLEM + REAL PHOTOS -->
    <section id="problem" class="section">
      <div class="container">
        <div class="section-header">
          <span class="badge">The Problem</span>
          <h2>Stock exists a few kilometres away, hidden in silos</h2>
          <p>
            Every hour a machine stands idle costs output, delays customer orders, and idles workers—even while the
            exact bearing, sensor, belt, or valve sits on a nearby shelf.
          </p>
        </div>

        <div class="grid-3">
          <article class="card photo-card">
            <img
              src="/landing/images/hero-factory.jpg"
              alt="Factory maintenance engineer holding a bearing on the production floor"
              class="photo-card-img"
            />
            <div class="photo-card-body">
              <h3>Maintenance &amp; Procurement</h3>
              <p>
                Under pressure to restart the line quickly while still needing part compatibility certainty,
                trusted local suppliers, and GST-compliant invoices.
              </p>
            </div>
          </article>

          <article class="card photo-card">
            <img
              src="/landing/images/databridge-sync.jpg"
              alt="Messy spreadsheet inventory mapped via DataBridge desktop"
              class="photo-card-img"
            />
            <div class="photo-card-body">
              <h3>Imperfect Shop-Floor Data</h3>
              <p>
                SMEs in MIDC and MIHAN keep stock on paper registers or basic spreadsheets with inconsistent part names
                and missing SKUs—so traditional directories fail.
              </p>
            </div>
          </article>

          <article class="card photo-card">
            <img
              src="/landing/images/dealer-shelf.jpg"
              alt="Local industrial spare parts shelf with bearings, belts, sensors, and valves"
              class="photo-card-img"
            />
            <div class="photo-card-body">
              <h3>Dealers &amp; Repair Shops</h3>
              <p>
                Hold ready new and refurbished spares across local industrial estates that buyers cannot see during an
                emergency breakdown.
              </p>
            </div>
          </article>
        </div>
      </div>
    </section>

    <!-- SECTION 4: INTERACTIVE ZOHO-STYLE "WHAT WE BUILT" MODULE EXPLORER -->
    <section id="what-we-built" class="section">
      <div class="container">
        <div class="section-header">
          <span class="badge badge-navy">What We Built</span>
          <h2>Explore every module powering Spare Setu</h2>
          <p>
            Click any module on the left to inspect its live workflow, photos, and interactive simulator on the right.
          </p>
        </div>

        <div class="explorer-grid">
          <!-- Left interactive rail -->
          <div class="explorer-rail" role="tablist" aria-label="Spare Setu modules" aria-orientation="vertical">
            <button class="rail-item" type="button" role="tab" aria-selected="true" aria-controls="mod-snap" id="rail-snap">
              <span class="rail-num">1</span>
              <span>
                <span class="rail-title">Snap &amp; Speak AI</span>
                <span class="rail-sub">Photo + EN/HI/MR voice note → structured request in &lt;60s</span>
              </span>
            </button>

            <button class="rail-item" type="button" role="tab" aria-selected="false" aria-controls="mod-match" id="rail-match">
              <span class="rail-num">2</span>
              <span>
                <span class="rail-title">Smart Match &amp; Wave Routing</span>
                <span class="rail-sub">Top 5 suppliers first, auto-widen up to 150 km + SMS fallback</span>
              </span>
            </button>

            <button class="rail-item" type="button" role="tab" aria-selected="false" aria-controls="mod-sub" id="rail-sub">
              <span class="rail-num">3</span>
              <span>
                <span class="rail-title">ISO 15 Substitute Finder</span>
                <span class="rail-sub">Bore/OD/width/seal comparison + technician approval lock</span>
              </span>
            </button>

            <button class="rail-item" type="button" role="tab" aria-selected="false" aria-controls="mod-bridge" id="rail-bridge">
              <span class="rail-num">4</span>
              <span>
                <span class="rail-title">DataBridge Desktop (.exe)</span>
                <span class="rail-sub">Imperfect Excel/Tally column auto-mapping + SQLite IDs</span>
              </span>
            </button>

            <button class="rail-item" type="button" role="tab" aria-selected="false" aria-controls="mod-trust" id="rail-trust">
              <span class="rail-num">5</span>
              <span>
                <span class="rail-title">KYB, Handover &amp; Live Tracking</span>
                <span class="rail-sub">GSTIN verification, 6-digit code, rider map &amp; Razorpay/GST</span>
              </span>
            </button>
          </div>

          <!-- Right interactive visual canvas -->
          <div class="explorer-stage">
            <!-- MODULE 1: SNAP & SPEAK AI -->
            <div id="mod-snap" class="stage-panel active" role="tabpanel" aria-labelledby="rail-snap">
              <div class="stage-split">
                <div>
                  <span class="badge badge-amber">V2 · Gemini Multimodal</span>
                  <h3 style="font-size: 22px; font-weight: 700; margin: 10px 0 8px;">Snap a photo, speak in your language</h3>
                  <p style="font-size: 14px; color: var(--muted);">
                    No typing part numbers with greasy hands. Upload a photo of the damaged part or box plus a voice
                    note in English, Hindi, or Marathi—our server extracts part type, brand, size, and urgency with
                    uncertain-field warnings and instant manual fallback.
                  </p>

                  <!-- Interactive Voice Language Switcher -->
                  <div class="sandbox-box">
                    <div class="sandbox-header">
                      <span>Voice Note Transcript Preview</span>
                      <div class="chip-row" style="margin: 0;">
                        <button class="chip-btn lang-sim-btn" type="button" aria-pressed="true" data-lang="en">EN</button>
                        <button class="chip-btn lang-sim-btn" type="button" aria-pressed="false" data-lang="hi">हिन्दी</button>
                        <button class="chip-btn lang-sim-btn" type="button" aria-pressed="false" data-lang="mr">मराठी</button>
                      </div>
                    </div>
                    <div id="langSimText" style="font-size: 13px; color: var(--fg); background: var(--subtle); padding: 10px; border-radius: 8px; border: 1px solid var(--border);">
                      "Conveyor roller 6205-2RS bearing jammed, need 2 pieces urgently — line is stopped."
                      <div style="margin-top: 6px; font-size: 11px; color: var(--success); font-weight: 600;">
                        → Parsed: 6205-2RS · Qty 2 · Urgency: LINE DOWN (30 km)
                      </div>
                    </div>
                  </div>
                </div>

                <div class="stage-media">
                  <img src="/landing/images/mobile-snap-ai.jpg" alt="Spare Setu mobile app Snap and Speak AI screen" />
                  <div class="stage-media-caption">
                    <span>Mobile Request Screen</span>
                    <span>EN / HI / MR Native</span>
                  </div>
                </div>
              </div>
            </div>

            <!-- MODULE 2: SMART MATCH -->
            <div id="mod-match" class="stage-panel" role="tabpanel" aria-labelledby="rail-match">
              <div class="stage-split">
                <div>
                  <span class="badge badge-amber">V3 · Smart Match &amp; Wave Router</span>
                  <h3 style="font-size: 22px; font-weight: 700; margin: 10px 0 8px;">Top 5 suppliers first—then auto-widen</h3>
                  <p style="font-size: 14px; color: var(--muted);">
                    Requests never blast blindly. Spare Setu ranks local stock &amp; category dealers, alerts the best 5
                    first, and automatically widens the radius if unanswered—plus sends Brevo SMS to dealers without
                    the app.
                  </p>

                  <!-- Interactive Urgency Simulator -->
                  <div class="sandbox-box">
                    <div class="sandbox-header">
                      <span>Urgency Tier Simulator</span>
                      <div class="chip-row" style="margin: 0;">
                        <button class="chip-btn urg-btn" type="button" aria-pressed="true" data-urg="linedown">Line Down</button>
                        <button class="chip-btn urg-btn" type="button" aria-pressed="false" data-urg="urgent">Urgent</button>
                        <button class="chip-btn urg-btn" type="button" aria-pressed="false" data-urg="planned">Planned</button>
                      </div>
                    </div>
                    <div id="urgOutput" style="font-size: 13px; padding: 10px; background: var(--subtle); border-radius: 8px; border: 1px solid var(--border);">
                      <strong>Initial radius: 30 km</strong> · Expiry: 24 h · Auto-widens every <strong>10 min</strong> up to 150 km
                    </div>
                    <div class="score-row"><span class="score-label">Text &amp; Alias (50%)</span><div class="score-track"><div class="score-fill" style="width: 92%;"></div></div></div>
                    <div class="score-row"><span class="score-label">Distance (20%)</span><div class="score-track"><div class="score-fill" style="width: 84%;"></div></div></div>
                    <div class="score-row"><span class="score-label">Freshness + Trust + Speed (30%)</span><div class="score-track"><div class="score-fill" style="width: 88%;"></div></div></div>
                  </div>
                </div>

                <div class="stage-media">
                  <img src="/landing/images/dealer-shelf.jpg" alt="Local industrial spare parts supplier inventory rack" />
                  <div class="stage-media-caption">
                    <span>Local Dealer &amp; Factory Stores</span>
                    <span>Push + Email + SMS</span>
                  </div>
                </div>
              </div>
            </div>

            <!-- MODULE 3: SUBSTITUTE FINDER -->
            <div id="mod-sub" class="stage-panel" role="tabpanel" aria-labelledby="rail-sub">
              <div>
                <span class="badge badge-success">V4 · ISO 15 Bearing Table + Technician Lock</span>
                <h3 style="font-size: 22px; font-weight: 700; margin: 10px 0 8px;">Safe verified substitutes when exact stock is out</h3>
                <p style="font-size: 14px; color: var(--muted);">
                  Rule-based dimension &amp; seal matching across 6000/6200/6300 series bearings (SKF, FAG, NSK, NTN)
                  with AI strictly explaining verified specs—never guessing fitment. Ordering is blocked until a
                  maintenance technician or admin records approval.
                </p>

                <div class="sandbox-box">
                  <div class="sandbox-header">
                    <span>Interactive Bearing Substitute Check: Required <code>SKF 6205-2RSH</code></span>
                    <button id="techApproveBtn" class="btn btn-primary" type="button" style="padding: 6px 12px; font-size: 12px;">
                      Approve Substitute
                    </button>
                  </div>
                  <table class="mini-table">
                    <thead>
                      <tr>
                        <th>Spec</th>
                        <th>Required (6205-2RSH)</th>
                        <th>Nearby Offer (FAG 6205-2RSR)</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr><td>Bore (d)</td><td>25 mm</td><td>25 mm</td><td><span class="badge badge-success" style="padding: 2px 8px;">Exact</span></td></tr>
                      <tr><td>Outer Dia (D)</td><td>52 mm</td><td>52 mm</td><td><span class="badge badge-success" style="padding: 2px 8px;">Exact</span></td></tr>
                      <tr><td>Width (B)</td><td>15 mm</td><td>15 mm</td><td><span class="badge badge-success" style="padding: 2px 8px;">Exact</span></td></tr>
                      <tr><td>Seal Type</td><td>2RS (Dual Rubber)</td><td>2RSR (Dual Lip)</td><td><span class="badge badge-amber" style="padding: 2px 8px;">Equivalent</span></td></tr>
                    </tbody>
                  </table>
                  <div id="techApproveStatus" style="margin-top: 10px; font-size: 12px; color: var(--muted);">
                    Order checkout is currently locked (<code>409 TECHNICIAN_APPROVAL_REQUIRED</code>). Click "Approve Substitute" to simulate technician sign-off.
                  </div>
                </div>
              </div>
            </div>

            <!-- MODULE 4: DATABRIDGE -->
            <div id="mod-bridge" class="stage-panel" role="tabpanel" aria-labelledby="rail-bridge">
              <div class="stage-split">
                <div>
                  <span class="badge badge-amber">DataBridge · Python + PySide6 (.exe)</span>
                  <h3 style="font-size: 22px; font-weight: 700; margin: 10px 0 8px;">Works with messy spreadsheets &amp; missing SKUs</h3>
                  <p style="font-size: 14px; color: var(--muted);">
                    Reads <code>.xlsx</code> and <code>.xlsm</code> (with <code>keep_vba=True</code>), auto-detects header
                    rows, generates stable SQLite product IDs when SKUs don't exist, and syncs to Spare Setu without
                    modifying your original workbook silently.
                  </p>

                  <!-- Interactive Excel Format Switcher -->
                  <div class="sandbox-box">
                    <div class="sandbox-header">
                      <span>Test Sheet Preset:</span>
                      <div class="chip-row" style="margin: 0;">
                        <button class="chip-btn sheet-btn" type="button" aria-pressed="true" data-sheet="tally">Tally Export</button>
                        <button class="chip-btn sheet-btn" type="button" aria-pressed="false" data-sheet="shop">Shop Excel</button>
                        <button class="chip-btn sheet-btn" type="button" aria-pressed="false" data-sheet="paper">Register OCR</button>
                      </div>
                    </div>
                    <table class="mini-table">
                      <thead><tr><th>Source Column</th><th>Mapped Field</th><th>Sample</th></tr></thead>
                      <tbody id="sheetPreviewBody">
                        <tr><td><code>Item Description</code></td><td><strong>product_name</strong></td><td>SKF 6205-2RS Bearing</td></tr>
                        <tr><td><code>Closing Qty</code></td><td><strong>quantity</strong></td><td>14 Nos</td></tr>
                        <tr><td><code>Rate</code></td><td><strong>selling_price</strong></td><td>₹ 310.50</td></tr>
                        <tr><td><em>Missing SKU</em></td><td><strong>internal_product_id</strong></td><td>Auto-ID (SQLite)</td></tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                <div class="stage-media">
                  <img src="/landing/images/databridge-sync.jpg" alt="DataBridge Windows desktop Excel mapping interface" />
                  <div class="stage-media-caption">
                    <span>DataBridge Windows App</span>
                    <span>.xlsx / .xlsm Safe Sync</span>
                  </div>
                </div>
              </div>
            </div>

            <!-- MODULE 5: KYB & HANDOVER -->
            <div id="mod-trust" class="stage-panel" role="tabpanel" aria-labelledby="rail-trust">
              <div>
                <span class="badge badge-navy">Indian B2B Trust &amp; Fulfilment</span>
                <h3 style="font-size: 22px; font-weight: 700; margin: 10px 0 8px;">GSTIN-verified businesses, live rider tracking &amp; handover code</h3>
                <p style="font-size: 14px; color: var(--muted);">
                  Every business verifies GSTIN (checksum + PAN derivation) or Udyam, contacts stay masked in chat until
                  an order exists, CGST/SGST/IGST is calculated in integer paise, and a 6-digit SHA-256 handover code
                  proves gate delivery.
                </p>

                <!-- Interactive Order Timeline -->
                <div class="sandbox-box">
                  <div class="sandbox-header">
                    <span>Click any stage to inspect live order state:</span>
                    <div class="chip-row" style="margin: 0;">
                      <button class="chip-btn order-step-btn" type="button" aria-pressed="true" data-step="placed">1. Placed</button>
                      <button class="chip-btn order-step-btn" type="button" aria-pressed="false" data-step="rider">2. Rider Tracked</button>
                      <button class="chip-btn order-step-btn" type="button" aria-pressed="false" data-step="handover">3. Gate Handover</button>
                    </div>
                  </div>
                  <div id="orderStepOutput" style="padding: 12px; border-radius: 8px; background: var(--subtle); border: 1px solid var(--border); font-size: 13px;">
                    <strong>Order Placed &amp; Stock Reserved:</strong> Immutable buyer/seller GSTIN snapshots locked inside Postgres transaction (<code>SELECT ... FOR UPDATE</code>). Buyer receives one-time 6-digit handover code.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- SECTION 5: INTERACTIVE CLUSTER ROLLOUT + FAQ -->
    <section id="rollout" class="section" style="border-bottom: none;">
      <div class="container">
        <div class="section-header">
          <span class="badge">Start Small, Grow by Area</span>
          <h2>Built for one industrial belt first, scaling across MIDC &amp; MIHAN</h2>
          <p>
            Click an industrial cluster below to see how Spare Setu starts with a handful of factories &amp; dealers and
            expands with zero code changes via <code>industrial_area</code> radius matching.
          </p>
        </div>

        <div class="cluster-tabs" role="tablist" aria-label="Industrial area rollout stages">
          <button class="cluster-btn" type="button" role="tab" aria-selected="true" aria-controls="cl-hingna" id="btn-hingna">
            <span class="badge badge-success" style="padding: 2px 8px;">Phase 1</span> MIDC Hingna
          </button>
          <button class="cluster-btn" type="button" role="tab" aria-selected="false" aria-controls="cl-butibori" id="btn-butibori">
            <span class="badge badge-amber" style="padding: 2px 8px;">Phase 2</span> MIDC Butibori
          </button>
          <button class="cluster-btn" type="button" role="tab" aria-selected="false" aria-controls="cl-mihan" id="btn-mihan">
            <span class="badge badge-navy" style="padding: 2px 8px;">Phase 3</span> MIHAN &amp; Kalmeshwar
          </button>
        </div>

        <div id="cl-hingna" class="card-subtle cluster-detail active" role="tabpanel" aria-labelledby="btn-hingna" style="margin-bottom: 48px;">
          <div>
            <span class="badge badge-success">Seeded Launch Cluster</span>
            <h3 style="font-size: 22px; font-weight: 700; margin: 10px 0 8px;">10–15 Factories &amp; 5–8 Local Dealers</h3>
            <p style="font-size: 14px; color: var(--muted);">
              Start tightly in one estate: import existing Tally/Excel stock via DataBridge, scan paper registers with
              the app, and verify KYB the same day so line-down requests get quotes in minutes.
            </p>
          </div>
          <div class="card">
            <div style="font-size: 12px; color: var(--muted); font-weight: 600;">PILOT FOCUS</div>
            <div style="font-size: 20px; font-weight: 700; margin: 4px 0;">Minutes to First Quote</div>
            <p style="font-size: 13px; color: var(--muted);">Category &amp; brand dealer routing ensures phones buzz even while stock catalogs grow.</p>
          </div>
        </div>

        <div id="cl-butibori" class="card-subtle cluster-detail" role="tabpanel" aria-labelledby="btn-butibori" style="margin-bottom: 48px;">
          <div>
            <span class="badge badge-amber">Idle Factory Spares → Supply</span>
            <h3 style="font-size: 22px; font-weight: 700; margin: 10px 0 8px;">Every Buyer Becomes a Neighbouring Supplier</h3>
            <p style="font-size: 14px; color: var(--muted);">
              Factories list idle surplus spares sitting in their stores, flipping <code>is_live</code> on Butibori so
              radius matching connects Hingna and Butibori automatically for urgent breakdowns.
            </p>
          </div>
          <div class="card">
            <div style="font-size: 12px; color: var(--muted); font-weight: 600;">RADIUS BRIDGE</div>
            <div style="font-size: 20px; font-weight: 700; margin: 4px 0;">25–60 km Cross-Estate Match</div>
            <p style="font-size: 13px; color: var(--muted);">Auto-widening waves reach neighbouring estates up to 150 km when rare parts are needed.</p>
          </div>
        </div>

        <div id="cl-mihan" class="card-subtle cluster-detail" role="tabpanel" aria-labelledby="btn-mihan" style="margin-bottom: 48px;">
          <div>
            <span class="badge badge-navy">Regional Network Effects</span>
            <h3 style="font-size: 22px; font-weight: 700; margin: 10px 0 8px;">Demand Signals Power Local Stocking</h3>
            <p style="font-size: 14px; color: var(--muted);">
              Every request with no immediate local stock becomes a demand signal in
              <code>/v1/inventory/recommendations</code>—showing MIHAN &amp; Kalmeshwar dealers which fast-moving parts
              nearby factories keep asking for.
            </p>
          </div>
          <div class="card">
            <div style="font-size: 12px; color: var(--muted); font-weight: 600;">SMART INVENTORY</div>
            <div style="font-size: 20px; font-weight: 700; margin: 4px 0;">90-Day Nearby Demand</div>
            <p style="font-size: 13px; color: var(--muted);">Plain-language restock alerts turn regional demand into higher local fill rates.</p>
          </div>
        </div>

        <!-- FAQ Accordion -->
        <div class="section-header" style="margin-bottom: 20px;">
          <span class="badge">Quick Answers</span>
          <h2 style="font-size: 26px;">Frequently asked questions</h2>
        </div>

        <div class="faq-list">
          <div class="faq-item open">
            <button class="faq-q" type="button" aria-expanded="true">
              <span>What if a factory or dealer keeps stock on paper or messy Excel?</span>
              <span aria-hidden="true">−</span>
            </button>
            <div class="faq-a">
              Use <strong>DataBridge (.exe)</strong> for Excel/Tally sheets (it auto-detects headers, maps arbitrary
              columns, and creates stable IDs even without SKUs) or use the mobile app's <strong>PP-OCRv6 register
              scanner</strong> to turn a photo of a paper register page into stock items.
            </div>
          </div>

          <div class="faq-item">
            <button class="faq-q" type="button" aria-expanded="false">
              <span>Do nearby dealers need the Spare Setu app installed to receive urgent alerts?</span>
              <span aria-hidden="true">+</span>
            </button>
            <div class="faq-a">
              No. While app users receive high-priority push notifications and inbox alerts, suppliers without a
              registered push token automatically receive a Brevo transactional SMS fallback alert.
            </div>
          </div>

          <div class="faq-item">
            <button class="faq-q" type="button" aria-expanded="false">
              <span>How do you make sure a substitute bearing won't damage a machine?</span>
              <span aria-hidden="true">+</span>
            </button>
            <div class="faq-a">
              The Substitute Finder uses a hand-checked ISO 15 bearing dimension and seal compatibility table (not
              free-form AI guessing). Equivalent quotes remain blocked at checkout until a maintenance technician,
              owner, or admin explicitly records approval.
            </div>
          </div>
        </div>
      </div>
    </section>
  </main>

  <footer class="site-footer" style="border-top: 1px solid var(--border);">
    <div class="container footer-inner">
      <div style="display: flex; align-items: center; gap: 10px;">
        <img src="/landing/logo.jpg" alt="Spare Setu logo" style="width: 24px; height: 24px; border-radius: 6px; border: 1px solid var(--border);" />
        <span><strong>Spare Setu</strong> — Cutting industrial downtime across MIDC &amp; MIHAN</span>
      </div>
      <div class="footer-links">
        <a href="#demo-video">Video &amp; Downloads</a>
        <a href="#problem">The Problem</a>
        <a href="#what-we-built">What We Built</a>
        <a href="/health">API Health</a>
      </div>
    </div>
  </footer>

  <script>
    (function () {
      // 1. Theme toggle
      var root = document.documentElement;
      var btn = document.getElementById("themeToggle");
      var icon = document.getElementById("themeIcon");
      var label = document.getElementById("themeLabel");

      function syncThemeUi(theme) {
        if (!icon || !label) return;
        if (theme === "dark") {
          icon.textContent = "☀";
          label.textContent = "Light mode";
        } else {
          icon.textContent = "☾";
          label.textContent = "Dark mode";
        }
      }

      syncThemeUi(root.getAttribute("data-theme") || "light");

      if (btn) {
        btn.addEventListener("click", function () {
          var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
          root.setAttribute("data-theme", next);
          syncThemeUi(next);
          try { localStorage.setItem("sparesetu_landing_theme", next); } catch (e) {}
        });
      }

      // 2. Hero Line-Down Simulator
      var heroSimData = {
        bearing: {
          title: "3 verified matches within 6.4 km",
          sub: "SKF 6205-2RSH + ISO 15 FAG substitute available",
          eta: "ETA ~25 min"
        },
        sensor: {
          title: "2 dealers stocked within 9.1 km",
          sub: "Omron / Pepperl+Fuchs M12 PNP NO (verified KYB)",
          eta: "ETA ~35 min"
        },
        belt: {
          title: "4 matches across MIDC Hingna",
          sub: "Fenner / Pix B52 Classical V-Belt ready for pickup",
          eta: "ETA ~20 min"
        },
        valve: {
          title: "2 local repair & supply shops nearby",
          sub: "1-inch forged brass ball valve + DataBridge synced stock",
          eta: "ETA ~30 min"
        }
      };

      var heroOut = document.getElementById("heroSimOutput");
      document.querySelectorAll("[data-part]").forEach(function (chip) {
        chip.addEventListener("click", function () {
          document.querySelectorAll("[data-part]").forEach(function (c) {
            c.setAttribute("aria-pressed", c === chip ? "true" : "false");
          });
          var d = heroSimData[chip.getAttribute("data-part")];
          if (d && heroOut) {
            heroOut.innerHTML =
              '<div><strong>' + d.title + '</strong> (MIDC Hingna)<div style="font-size: 12px; color: var(--muted);">' + d.sub + '</div></div>' +
              '<span class="badge badge-success">' + d.eta + '</span>';
          }
        });
      });

      // 3. Zoho-style "What We Built" Module Rail
      var railBtns = document.querySelectorAll(".rail-item");
      var stagePanels = document.querySelectorAll(".stage-panel");
      railBtns.forEach(function (rb) {
        rb.addEventListener("click", function () {
          var id = rb.getAttribute("aria-controls");
          railBtns.forEach(function (b) { b.setAttribute("aria-selected", b === rb ? "true" : "false"); });
          stagePanels.forEach(function (p) { p.classList.toggle("active", p.id === id); });
        });
      });

      // 4. Snap & Speak Language Simulator
      var langMap = {
        en: '"Conveyor roller 6205-2RS bearing jammed, need 2 pieces urgently — line is stopped."<div style="margin-top:6px;font-size:11px;color:var(--success);font-weight:600;">→ Parsed: 6205-2RS · Qty 2 · Urgency: LINE DOWN (30 km)</div>',
        hi: '"कन्वेयर रोलर का 6205-2RS बेयरिंग जाम हो गया है, तुरंत 2 पीस चाहिए — लाइन बंद है।"<div style="margin-top:6px;font-size:11px;color:var(--success);font-weight:600;">→ Parsed (Hindi): 6205-2RS · Qty 2 · Urgency: LINE DOWN (30 km)</div>',
        mr: '"कन्व्हेयर रोलरची 6205-2RS बेअरिंग जाम झाली आहे, लगेच 2 नग हवेत — लाईन बंद आहे।"<div style="margin-top:6px;font-size:11px;color:var(--success);font-weight:600;">→ Parsed (Marathi): 6205-2RS · Qty 2 · Urgency: LINE DOWN (30 km)</div>'
      };
      var langText = document.getElementById("langSimText");
      document.querySelectorAll(".lang-sim-btn").forEach(function (lb) {
        lb.addEventListener("click", function () {
          document.querySelectorAll(".lang-sim-btn").forEach(function (b) { b.setAttribute("aria-pressed", b === lb ? "true" : "false"); });
          var k = lb.getAttribute("data-lang");
          if (langText && langMap[k]) langText.innerHTML = langMap[k];
        });
      });

      // 5. Urgency Simulator
      var urgMap = {
        linedown: '<strong>Initial radius: 30 km</strong> · Expiry: 24 h · Auto-widens every <strong>10 min</strong> up to 150 km',
        urgent: '<strong>Initial radius: 25 km</strong> · Expiry: 72 h · Auto-widens every <strong>30 min</strong> up to 150 km',
        planned: '<strong>Initial radius: 60 km</strong> · Expiry: 14 days · Auto-widens every <strong>2 hours</strong> up to 150 km'
      };
      var urgOut = document.getElementById("urgOutput");
      document.querySelectorAll(".urg-btn").forEach(function (ub) {
        ub.addEventListener("click", function () {
          document.querySelectorAll(".urg-btn").forEach(function (b) { b.setAttribute("aria-pressed", b === ub ? "true" : "false"); });
          var k = ub.getAttribute("data-urg");
          if (urgOut && urgMap[k]) urgOut.innerHTML = urgMap[k];
        });
      });

      // 6. Technician Substitute Approval Toggle
      var approveBtn = document.getElementById("techApproveBtn");
      var approveStatus = document.getElementById("techApproveStatus");
      var approved = false;
      if (approveBtn && approveStatus) {
        approveBtn.addEventListener("click", function () {
          approved = !approved;
          if (approved) {
            approveBtn.textContent = "Approved ✓";
            approveStatus.innerHTML = '<span style="color:var(--success);font-weight:600;">Technician approval recorded (Maintenance Lead · immutable order snapshot unlocked).</span>';
          } else {
            approveBtn.textContent = "Approve Substitute";
            approveStatus.innerHTML = 'Order checkout is currently locked (<code>409 TECHNICIAN_APPROVAL_REQUIRED</code>). Click "Approve Substitute" to simulate technician sign-off.';
          }
        });
      }

      // 7. DataBridge Sheet Preset Switcher
      var sheetPresets = {
        tally: [
          ["Item Description", "product_name", "SKF 6205-2RS Bearing"],
          ["Closing Qty", "quantity", "14 Nos"],
          ["Rate", "selling_price", "₹ 310.50"],
          ["(No SKU Column)", "internal_product_id", "Auto-ID (SQLite)"]
        ],
        shop: [
          ["Part Name", "product_name", "Omron E2E M12 Sensor"],
          ["Stock", "quantity", "6 PCS"],
          ["Make", "brand", "Omron"],
          ["Rack / Bin", "warehouse", "Shelf B-04"]
        ],
        paper: [
          ["OCR Line 1", "product_name", "Fenner V-Belt B52"],
          ["OCR Qty", "quantity", "9"],
          ["OCR Price", "selling_price", "₹ 240"],
          ["Review State", "status", "Verified Draft"]
        ]
      };
      var sheetBody = document.getElementById("sheetPreviewBody");
      document.querySelectorAll(".sheet-btn").forEach(function (sb) {
        sb.addEventListener("click", function () {
          document.querySelectorAll(".sheet-btn").forEach(function (b) { b.setAttribute("aria-pressed", b === sb ? "true" : "false"); });
          var rows = sheetPresets[sb.getAttribute("data-sheet")];
          if (sheetBody && rows) {
            sheetBody.innerHTML = rows.map(function (r) {
              return "<tr><td><code>" + r[0] + "</code></td><td><strong>" + r[1] + "</strong></td><td>" + r[2] + "</td></tr>";
            }).join("");
          }
        });
      });

      // 8. Order Lifecycle Stepper
      var orderSteps = {
        placed: '<strong>Order Placed &amp; Stock Reserved:</strong> Immutable buyer/seller GSTIN snapshots locked inside Postgres transaction (<code>SELECT ... FOR UPDATE</code>). Buyer receives one-time 6-digit handover code.',
        rider: '<strong>Rider Booked &amp; Live Tracking:</strong> Seller books rider; rider opens browser link <code>/track/:token</code> (no app needed) to stream live GPS distance to factory gate.',
        handover: '<strong>6-Digit Gate Handover &amp; GST Record:</strong> Driver enters buyer\'s 6-digit SHA-256 verified code at gate. Order completes, stock decrements, and reputation score updates.'
      };
      var orderOut = document.getElementById("orderStepOutput");
      document.querySelectorAll(".order-step-btn").forEach(function (ob) {
        ob.addEventListener("click", function () {
          document.querySelectorAll(".order-step-btn").forEach(function (b) { b.setAttribute("aria-pressed", b === ob ? "true" : "false"); });
          var k = ob.getAttribute("data-step");
          if (orderOut && orderSteps[k]) orderOut.innerHTML = orderSteps[k];
        });
      });

      // 9. Industrial Cluster Switcher
      var clBtns = document.querySelectorAll(".cluster-btn");
      var clPanels = document.querySelectorAll(".cluster-detail");
      clBtns.forEach(function (cb) {
        cb.addEventListener("click", function () {
          var id = cb.getAttribute("aria-controls");
          clBtns.forEach(function (b) { b.setAttribute("aria-selected", b === cb ? "true" : "false"); });
          clPanels.forEach(function (p) { p.classList.toggle("active", p.id === id); });
        });
      });

      // 10. FAQ Accordion
      document.querySelectorAll(".faq-q").forEach(function (q) {
        q.addEventListener("click", function () {
          var item = q.parentElement;
          if (!item) return;
          var willOpen = !item.classList.contains("open");
          item.classList.toggle("open", willOpen);
          q.setAttribute("aria-expanded", willOpen ? "true" : "false");
          var sign = q.querySelector("span:last-child");
          if (sign) sign.textContent = willOpen ? "−" : "+";
        });
      });
    })();
  </script>
</body>
</html>`;
}
