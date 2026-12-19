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
        <div class="video-play-ring" aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor">
            <path d="M8 5.14v14l11-7-11-7z"/>
          </svg>
        </div>
        <p class="video-ph-title">YouTube Demo Video Ready</p>
        <p class="video-ph-desc">
          Set <code>youtubeUrl</code> in <code>backend/src/landing/config.ts</code> to render your live walkthrough video here.
        </p>
        <a class="btn btn-secondary" href="${escapeHtml(LANDING_LINKS.youtubeUrl)}" target="_blank" rel="noopener noreferrer">
          Open Video Link
        </a>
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
      --accent-fg: #000000;
      --accent-tint: rgba(245, 158, 10, 0.14);
      --navy: #93c5fd;
      --navy-tint: rgba(147, 197, 253, 0.12);
      --field-bg: #404040;
      --segment: #262626;
      --border: #404040;
      --success: #00b67f;
      --success-tint: rgba(0, 182, 127, 0.14);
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

    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 0.88em;
      background: var(--subtle);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 2px 6px;
    }

    .container {
      width: 100%;
      max-width: 1120px;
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
      gap: 24px;
      font-size: 14px;
      font-weight: 500;
      color: var(--muted);
    }

    .nav-links a:hover {
      color: var(--fg);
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
      transition: border-color 0.15s ease, background-color 0.15s ease;
    }

    .btn-primary {
      background: var(--accent);
      color: var(--accent-fg);
      border-color: var(--accent);
    }

    .btn-primary:hover {
      background: #e08e05;
      border-color: #e08e05;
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

    /* Hero */
    .hero {
      padding: 56px 0 48px;
      border-bottom: 1px solid var(--border);
    }

    .hero-grid {
      display: grid;
      grid-template-columns: 1.15fr 0.85fr;
      gap: 32px;
      align-items: center;
    }

    .hero h1 {
      font-size: clamp(32px, 4.5vw, 48px);
      line-height: 1.1;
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
      margin-bottom: 28px;
    }

    .hero-cta-row {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      margin-bottom: 24px;
    }

    .hero-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      font-size: 13px;
      color: var(--muted);
    }

    .hero-meta-item {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .dot-accent {
      width: 8px;
      height: 8px;
      border-radius: 9999px;
      background: var(--accent);
      display: inline-block;
    }

    .hero-panel {
      display: flex;
      flex-direction: column;
      gap: 16px;
      background: var(--subtle);
      border: 1px solid var(--border);
      border-radius: 20px;
      padding: 24px;
    }

    .hero-logo-banner {
      display: flex;
      align-items: center;
      gap: 16px;
      padding-bottom: 16px;
      border-bottom: 1px solid var(--border);
    }

    .hero-logo-img {
      width: 76px;
      height: 76px;
      border-radius: 16px;
      border: 1px solid var(--border);
      object-fit: cover;
      background: #ffffff;
      flex-shrink: 0;
    }

    .stat-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 12px;
    }

    .stat-box {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 14px;
    }

    .stat-value {
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--fg);
    }

    .stat-label {
      font-size: 12px;
      color: var(--muted);
      margin-top: 2px;
    }

    .flow-strip {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 12px 14px;
      font-size: 12px;
      font-weight: 600;
    }

    .flow-arrow {
      color: var(--accent);
      font-weight: 700;
    }

    /* Sections */
    .section {
      padding: 64px 0;
      border-bottom: 1px solid var(--border);
    }

    .section-header {
      max-width: 680px;
      margin-bottom: 32px;
    }

    .section-header h2 {
      font-size: clamp(24px, 3vw, 32px);
      line-height: 1.2;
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

    .icon-box {
      width: 40px;
      height: 40px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--subtle);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--accent);
      margin-bottom: 14px;
    }

    .card h3,
    .card-subtle h3 {
      font-size: 18px;
      font-weight: 600;
      line-height: 1.3;
      margin-bottom: 8px;
    }

    .card p,
    .card-subtle p {
      font-size: 14px;
      color: var(--muted);
      line-height: 1.55;
    }

    /* Problem Callout Strip */
    .problem-banner {
      margin-top: 20px;
      padding: 18px 20px;
      border-radius: 14px;
      border: 1px solid rgba(245, 158, 10, 0.35);
      background: var(--accent-tint);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      font-size: 14px;
    }

    /* Video Section */
    .video-shell {
      border: 1px solid var(--border);
      border-radius: 16px;
      background: var(--subtle);
      padding: 12px;
    }

    .video-aspect {
      position: relative;
      width: 100%;
      padding-top: 56.25%;
      border-radius: 10px;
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
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 24px;
      gap: 12px;
    }

    .video-play-ring {
      width: 64px;
      height: 64px;
      border-radius: 9999px;
      background: var(--accent);
      color: var(--accent-fg);
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .video-ph-title {
      font-size: 18px;
      font-weight: 700;
    }

    .video-ph-desc {
      max-width: 48ch;
      font-size: 14px;
      color: var(--muted);
    }

    /* Tabs matching app/src/theme/reacticx.ts tabsPalette */
    .tabs-bar {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 6px;
      padding: 6px;
      border-radius: 12px;
      background: var(--field-bg);
      border: 1px solid var(--border);
      margin-bottom: 24px;
    }

    .tab-btn {
      font-family: inherit;
      font-size: 14px;
      font-weight: 600;
      padding: 9px 16px;
      border-radius: 8px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--muted);
      cursor: pointer;
    }

    .tab-btn[aria-selected="true"] {
      background: var(--segment);
      color: var(--fg);
      border-color: var(--border);
    }

    .tab-panel {
      display: none;
    }

    .tab-panel.active {
      display: block;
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

    /* DataBridge Mapping Preview */
    .mapping-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 14px;
      font-size: 13px;
    }

    .mapping-table th,
    .mapping-table td {
      text-align: left;
      padding: 10px 12px;
      border-bottom: 1px solid var(--border);
    }

    .mapping-table th {
      color: var(--muted);
      font-weight: 600;
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .mapping-table tr:last-child td {
      border-bottom: none;
    }

    /* Rollout Steps */
    .step-num {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      border-radius: 8px;
      background: var(--accent);
      color: var(--accent-fg);
      font-size: 13px;
      font-weight: 700;
      margin-bottom: 12px;
    }

    /* Downloads */
    .download-card {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 20px;
    }

    .download-footer {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-top: 16px;
      border-top: 1px solid var(--border);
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

    @media (max-width: 900px) {
      .hero-grid,
      .grid-3,
      .grid-4,
      .grid-2 {
        grid-template-columns: 1fr;
      }
      .nav-links {
        display: none;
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
        <a href="#problem">The Problem</a>
        <a href="#demo-video">Watch Video</a>
        <a href="#what-we-built">What We Built</a>
        <a href="#downloads">Downloads</a>
      </nav>

      <div class="header-actions">
        <span class="lang-pill" title="Mobile app supports English, Hindi, and Marathi">EN • हिं • म</span>
        <button id="themeToggle" class="theme-toggle" type="button" aria-label="Toggle color theme">
          <span id="themeIcon" aria-hidden="true">☀</span>
          <span id="themeLabel">Dark mode</span>
        </button>
      </div>
    </div>
  </header>

  <main id="top">
    <!-- HERO -->
    <section class="hero">
      <div class="container hero-grid">
        <div>
          <span class="badge badge-amber">Problem 2: The Missing Spare Part · MIDC &amp; MIHAN</span>
          <h1>
            A missing bearing shouldn't stop your <span>entire factory line.</span>
          </h1>
          <p class="hero-lead">
            Every hour a production line waits for a bearing, sensor, belt, or valve costs output and idles workers.
            Spare Setu connects factories in minutes to nearby factories, local dealers, and repair shops that already
            have the part—even if their stock lives on paper or messy spreadsheets.
          </p>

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

          <div class="hero-meta">
            <span class="hero-meta-item"><span class="dot-accent"></span> Mobile App (EN / HI / MR)</span>
            <span class="hero-meta-item"><span class="dot-accent"></span> DataBridge Windows Sync (.exe)</span>
            <span class="hero-meta-item"><span class="dot-accent"></span> GST &amp; KYB Verified B2B</span>
          </div>
        </div>

        <aside class="hero-panel" aria-label="Platform highlights">
          <div class="hero-logo-banner">
            <img src="/landing/logo.jpg" alt="Spare Setu app icon" class="hero-logo-img" />
            <div>
              <span class="badge badge-navy">Built &amp; Ready</span>
              <h2 style="font-size: 20px; font-weight: 700; margin-top: 6px;">Spare Setu Ecosystem</h2>
              <p style="font-size: 13px; color: var(--muted);">
                Mobile App + Smart Match API + DataBridge Desktop
              </p>
            </div>
          </div>

          <div class="stat-grid">
            <div class="stat-box">
              <div class="stat-value">&lt; 60 sec</div>
              <div class="stat-label">Photo or voice request (Snap &amp; Speak AI)</div>
            </div>
            <div class="stat-box">
              <div class="stat-value">Top 5 → 150 km</div>
              <div class="stat-label">Wave alert routing with auto-widen</div>
            </div>
            <div class="stat-box">
              <div class="stat-value">Excel &amp; Paper</div>
              <div class="stat-label">DataBridge + OCR for imperfect stock</div>
            </div>
            <div class="stat-box">
              <div class="stat-value">ISO 15 Check</div>
              <div class="stat-label">Verified bearing substitutes &amp; approval</div>
            </div>
          </div>

          <div class="flow-strip" aria-label="End-to-end flow">
            <span>1. Line Down</span>
            <span class="flow-arrow">→</span>
            <span>2. Nearby Quotes</span>
            <span class="flow-arrow">→</span>
            <span>3. 6-Digit Handover</span>
          </div>
        </aside>
      </div>
    </section>

    <!-- THE PROBLEM -->
    <section id="problem" class="section">
      <div class="container">
        <div class="section-header">
          <span class="badge">The Problem</span>
          <h2>Stock exists nearby, but nobody knows who has it</h2>
          <p>
            Spare parts sit in neighbouring factory stores, local dealers, and repair shops just kilometres away.
            Without a fast, trusted local network, maintenance teams wait days instead of hours.
          </p>
        </div>

        <div class="grid-3">
          <article class="card">
            <div class="icon-box" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/>
              </svg>
            </div>
            <h3>Maintenance &amp; Procurement</h3>
            <p>
              Under immediate pressure to restart a stopped machine while still needing verified suppliers,
              part compatibility certainty, and clean GST billing.
            </p>
          </article>

          <article class="card">
            <div class="icon-box" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M2 20h20M4 20V8l6 4V8l6 4V4h4v16"/>
              </svg>
            </div>
            <h3>SMEs in MIDC &amp; MIHAN</h3>
            <p>
              Small and medium manufacturers cannot afford multi-day stoppages. Many maintain spares on
              handwritten registers or basic spreadsheets with inconsistent naming.
            </p>
          </article>

          <article class="card">
            <div class="icon-box" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
              </svg>
            </div>
            <h3>Dealers &amp; Repair Shops</h3>
            <p>
              Hold ready new or refurbished spares on shelves and racks that are invisible to nearby factories
              during an emergency breakdown.
            </p>
          </article>
        </div>

        <div class="problem-banner">
          <div>
            <strong>Why generic B2B directories fail here:</strong> They expect clean SKUs and take days to reply.
            Spare Setu is built for <strong>imperfect shop-floor data</strong> and <strong>line-down urgency</strong>.
          </div>
          <a href="#what-we-built" class="badge badge-amber">See how we solved it →</a>
        </div>
      </div>
    </section>

    <!-- YOUTUBE DEMO VIDEO -->
    <section id="demo-video" class="section">
      <div class="container">
        <div class="section-header">
          <span class="badge badge-amber">Product Demo</span>
          <h2>Watch Spare Setu &amp; DataBridge in action</h2>
          <p>
            See how a stopped factory raises a photo/voice request, gets matched to nearby stock synced from a
            dealer's spreadsheet via DataBridge, approves a verified bearing substitute, and completes handover.
          </p>
        </div>

        <div class="video-shell">
          <div class="video-aspect">
            ${videoBlock}
          </div>
        </div>
      </div>
    </section>

    <!-- WHAT WE BUILT (3-TAB SHOWCASE) -->
    <section id="what-we-built" class="section">
      <div class="container">
        <div class="section-header">
          <span class="badge badge-navy">What We Built</span>
          <h2>One connected system across phone, cloud, and shop-floor PC</h2>
          <p>
            Every part of the workflow is implemented—from Hindi/Marathi voice requests and ISO bearing substitution
            to DataBridge Excel mapping for imperfect store records.
          </p>
        </div>

        <div class="tabs-bar" role="tablist" aria-label="What We Built components">
          <button class="tab-btn" type="button" role="tab" aria-selected="true" aria-controls="tab-buyer" id="btn-buyer">
            1. Mobile App (Buyer Flow)
          </button>
          <button class="tab-btn" type="button" role="tab" aria-selected="false" aria-controls="tab-supplier" id="btn-supplier">
            2. Supplier, Smart Match &amp; Trust
          </button>
          <button class="tab-btn" type="button" role="tab" aria-selected="false" aria-controls="tab-databridge" id="btn-databridge">
            3. DataBridge (Imperfect Data Sync)
          </button>
        </div>

        <!-- TAB 1: BUYER FLOW -->
        <div id="tab-buyer" class="tab-panel active" role="tabpanel" aria-labelledby="btn-buyer">
          <div class="grid-2">
            <article class="card">
              <span class="badge badge-amber">Snap &amp; Speak AI</span>
              <h3 style="margin-top: 12px;">Raise a line-down request in under 60 seconds</h3>
              <p>
                Built for a maintenance engineer standing next to a stopped machine with greasy hands and low network.
              </p>
              <ul class="feature-list">
                <li>
                  <span class="check-dot">✓</span>
                  <span><strong>Photo + Voice in English, Hindi, or Marathi:</strong> Gemini multimodal reads a bearing box photo and voice note to pre-fill part type, brand, size, and urgency.</span>
                </li>
                <li>
                  <span class="check-dot">✓</span>
                  <span><strong>Urgency Radius &amp; Instant Stock:</strong> Line-down (30 km), Urgent (25 km), or Planned (60 km), returning instant <code>inStockNearby</code> matches on submit.</span>
                </li>
                <li>
                  <span class="check-dot">✓</span>
                  <span><strong>Editable Draft + Manual Fallback:</strong> Uncertain AI fields are highlighted for quick review, and the manual form stays available anytime.</span>
                </li>
              </ul>
            </article>

            <article class="card">
              <span class="badge badge-success">Substitute Finder &amp; Handover</span>
              <h3 style="margin-top: 12px;">Verified alternatives &amp; fast gate handover</h3>
              <p>
                When the exact part number isn't nearby, Spare Setu safely checks compatible replacements and tracks delivery to the factory gate.
              </p>
              <ul class="feature-list">
                <li>
                  <span class="check-dot">✓</span>
                  <span><strong>ISO 15 Bearing Comparison:</strong> Hand-checked 6000/6200/6300 dimension &amp; seal table compares bore, outer diameter, width, and seal type side by side.</span>
                </li>
                <li>
                  <span class="check-dot">✓</span>
                  <span><strong>Mandatory Technician Approval:</strong> Equivalent quotes cannot be ordered until maintenance/admin approves, saved as an immutable audit record.</span>
                </li>
                <li>
                  <span class="check-dot">✓</span>
                  <span><strong>6-Digit Handover &amp; Live Tracking:</strong> Browser-based rider tracking link (<code>/track/:token</code>), SHA-256 handover code, Razorpay/offline payment, and GST invoice snapshots.</span>
                </li>
              </ul>
            </article>
          </div>
        </div>

        <!-- TAB 2: SUPPLIER & SMART MATCH -->
        <div id="tab-supplier" class="tab-panel" role="tabpanel" aria-labelledby="btn-supplier">
          <div class="grid-2">
            <article class="card">
              <span class="badge badge-amber">Smart Match &amp; Wave Routing</span>
              <h3 style="margin-top: 12px;">Reaches the right local supplier first—never spam</h3>
              <p>
                Ranked matching ensures urgent requests land with suppliers who actually have the part and reply fast.
              </p>
              <ul class="feature-list">
                <li>
                  <span class="check-dot">✓</span>
                  <span><strong>5-Component Match Score:</strong> Combines normalized part-number &amp; cross-reference text match (0.50), distance (0.20), stock freshness (0.10), trust (0.10), and reply speed (0.10).</span>
                </li>
                <li>
                  <span class="check-dot">✓</span>
                  <span><strong>Auto-Widening Waves:</strong> Wave 1 alerts the top 5 suppliers; if unanswered, the sweeper widens automatically (line-down 10 min, urgent 30 min) up to 150 km.</span>
                </li>
                <li>
                  <span class="check-dot">✓</span>
                  <span><strong>Push, Email &amp; SMS Fallback:</strong> Suppliers without the app still receive Brevo transactional SMS alerts so local dealers aren't missed.</span>
                </li>
              </ul>
            </article>

            <article class="card">
              <span class="badge badge-navy">Paper OCR &amp; Indian B2B Trust</span>
              <h3 style="margin-top: 12px;">From paper registers to KYB-verified quotes</h3>
              <p>
                Onboard shop stock directly from the mobile app while keeping every B2B transaction compliant and tamper-evident.
              </p>
              <ul class="feature-list">
                <li>
                  <span class="check-dot">✓</span>
                  <span><strong>Barcode &amp; Register OCR:</strong> Scan bearing boxes or photograph paper stock registers (on-device <code>PP-OCRv6</code> + AI parser) into editable stock drafts.</span>
                </li>
                <li>
                  <span class="check-dot">✓</span>
                  <span><strong>GSTIN &amp; Udyam KYB:</strong> Checksum-validated GSTIN, PAN derivation, document review, role-based access (maintenance cannot spend), and masked pre-order chat.</span>
                </li>
                <li>
                  <span class="check-dot">✓</span>
                  <span><strong>EN / HI / MR Native UI:</strong> Full localization in English, Hindi, and Marathi with Noto Sans Devanagari typography and Indian Rupee/GST formatting.</span>
                </li>
              </ul>
            </article>
          </div>
        </div>

        <!-- TAB 3: DATABRIDGE -->
        <div id="tab-databridge" class="tab-panel" role="tabpanel" aria-labelledby="btn-databridge">
          <div class="grid-2">
            <article class="card">
              <span class="badge badge-amber">DataBridge Desktop (.exe)</span>
              <h3 style="margin-top: 12px;">Built specifically for messy Excel &amp; Tally exports</h3>
              <p>
                Many factories and dealers keep spares in spreadsheets with no SKUs and inconsistent headers.
                DataBridge bridges their local PC files straight into Spare Setu without forcing a template change.
              </p>
              <ul class="feature-list">
                <li>
                  <span class="check-dot">✓</span>
                  <span><strong>Reads .xlsx &amp; .xlsm Safely:</strong> Auto-detects header rows, handles merged cells, preserves VBA macros (<code>keep_vba=True</code>), and never silently alters source files.</span>
                </li>
                <li>
                  <span class="check-dot">✓</span>
                  <span><strong>Intelligent Column Mapping:</strong> Automatically suggests mappings for arbitrary column names and lets store keepers adjust before previewing.</span>
                </li>
                <li>
                  <span class="check-dot">✓</span>
                  <span><strong>Stable Internal IDs in SQLite:</strong> Generates deterministic product IDs when no SKU column exists, avoids duplicates, and syncs cleanly to <code>/v1/inventory/*</code>.</span>
                </li>
              </ul>
            </article>

            <article class="card-subtle">
              <span class="badge">Live Column Mapping Example</span>
              <h3 style="margin-top: 12px;">Imperfect shop sheet → Normalized Spare Setu stock</h3>
              <p>How DataBridge maps arbitrary spreadsheet headers into searchable marketplace inventory:</p>
              <table class="mapping-table">
                <thead>
                  <tr>
                    <th>Messy Excel Header</th>
                    <th>Normalized Field</th>
                    <th>Example Value</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><code>Item Description</code></td>
                    <td><strong>product_name</strong></td>
                    <td>SKF 6205-2RS Bearing</td>
                  </tr>
                  <tr>
                    <td><code>Closing Qty</code></td>
                    <td><strong>quantity</strong></td>
                    <td>14 Nos</td>
                  </tr>
                  <tr>
                    <td><code>Make</code></td>
                    <td><strong>brand</strong></td>
                    <td>SKF</td>
                  </tr>
                  <tr>
                    <td><code>Rate</code></td>
                    <td><strong>selling_price</strong></td>
                    <td>₹ 310.50</td>
                  </tr>
                  <tr>
                    <td><em>(No SKU Column)</em></td>
                    <td><strong>internal_product_id</strong></td>
                    <td>Auto-generated in SQLite</td>
                  </tr>
                </tbody>
              </table>
            </article>
          </div>
        </div>
      </div>
    </section>

    <!-- START SMALL & GROW -->
    <section class="section">
      <div class="container">
        <div class="section-header">
          <span class="badge">Cluster Rollout Strategy</span>
          <h2>Start with a handful of factories, grow across every industrial belt</h2>
          <p>
            Spare Setu is designed to be immediately useful in a single industrial estate and scale smoothly via
            radius-based matching and live cluster activation.
          </p>
        </div>

        <div class="grid-4">
          <article class="card-subtle">
            <span class="step-num">1</span>
            <h3>Pilot in MIDC Hingna</h3>
            <p>
              Onboard 10–15 factories and 5–8 local dealers. Import their existing spreadsheets in minutes via DataBridge
              and verify KYB the same day.
            </p>
          </article>

          <article class="card-subtle">
            <span class="step-num">2</span>
            <h3>Idle Spares Become Supply</h3>
            <p>
              Factories list surplus bearings, belts, valves, and sensors sitting unused in their stores—turning every
              buyer into a potential neighbour supplier.
            </p>
          </article>

          <article class="card-subtle">
            <span class="step-num">3</span>
            <h3>Unlock Butibori &amp; MIHAN</h3>
            <p>
              Flip <code>is_live</code> on neighbouring <code>industrial_area</code> zones. Radius matching automatically
              bridges adjacent estates for rarer parts.
            </p>
          </article>

          <article class="card-subtle">
            <span class="step-num">4</span>
            <h3>Demand-Driven Stocking</h3>
            <p>
              Unfilled requests become stock recommendations (<code>/v1/inventory/recommendations</code>), showing dealers
              exactly which fast-moving spares to stock locally.
            </p>
          </article>
        </div>
      </div>
    </section>

    <!-- DOWNLOADS -->
    <section id="downloads" class="section" style="border-bottom: none;">
      <div class="container">
        <div class="section-header">
          <span class="badge badge-amber">Downloads</span>
          <h2>Get the Spare Setu App &amp; DataBridge Desktop</h2>
          <p>
            Run Spare Setu on shop-floor phones for instant line-down alerts, and install DataBridge on your store PC
            to sync existing Excel stock sheets automatically.
          </p>
        </div>

        <div class="grid-2">
          <article class="card download-card">
            <div>
              <span class="badge badge-navy">Mobile App</span>
              <h3 style="margin-top: 12px; font-size: 22px;">Spare Setu for Android</h3>
              <p style="margin-top: 8px;">
                Raise photo or voice requests in English, Hindi, or Marathi, scan bearing boxes &amp; paper registers,
                compare nearby quotes by ETA, approve verified substitutes, and track deliveries live.
              </p>
              <ul class="feature-list">
                <li><span class="check-dot">✓</span><span>Works for Factory Maintenance, Procurement, Dealers &amp; Repair Shops</span></li>
                <li><span class="check-dot">✓</span><span>Offline-friendly manual fallback &amp; one-tap stock freshness check</span></li>
              </ul>
            </div>
            <div class="download-footer">
              <span style="font-size: 13px; color: var(--muted); font-weight: 500;">${appVer}</span>
              <a class="btn btn-primary" href="${appUrl}" target="_blank" rel="noopener noreferrer">
                Download Mobile App
                <span aria-hidden="true">↓</span>
              </a>
            </div>
          </article>

          <article class="card download-card">
            <div>
              <span class="badge badge-amber">Desktop Excel Sync</span>
              <h3 style="margin-top: 12px; font-size: 22px;">DataBridge for Windows (.exe)</h3>
              <p style="margin-top: 8px;">
                Turn existing Tally or Excel stock sheets (<code>.xlsx</code> / <code>.xlsm</code>) into live Spare Setu
                inventory—even without SKU columns or standardized headers.
              </p>
              <ul class="feature-list">
                <li><span class="check-dot">✓</span><span>Smart header detection, column mapping &amp; local SQLite ID memory</span></li>
                <li><span class="check-dot">✓</span><span>Preserves source workbooks &amp; macros; previews before syncing</span></li>
              </ul>
            </div>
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
  </main>

  <footer class="site-footer" style="border-top: 1px solid var(--border);">
    <div class="container footer-inner">
      <div style="display: flex; align-items: center; gap: 10px;">
        <img src="/landing/logo.jpg" alt="Spare Setu logo" style="width: 24px; height: 24px; border-radius: 6px; border: 1px solid var(--border);" />
        <span><strong>Spare Setu</strong> — Cutting industrial downtime across MIDC &amp; MIHAN</span>
      </div>
      <div class="footer-links">
        <a href="#what-we-built">What We Built</a>
        <a href="#demo-video">Watch Video</a>
        <a href="#downloads">Downloads</a>
        <a href="/health">API Health</a>
      </div>
    </div>
  </footer>

  <script>
    (function () {
      // Theme toggle (Amber Minimal light/dark)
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
          var current = root.getAttribute("data-theme") === "dark" ? "dark" : "light";
          var next = current === "dark" ? "light" : "dark";
          root.setAttribute("data-theme", next);
          syncThemeUi(next);
          try {
            localStorage.setItem("sparesetu_landing_theme", next);
          } catch (e) {}
        });
      }

      // 3-tab "What We Built" switcher
      var tabs = document.querySelectorAll(".tab-btn");
      var panels = document.querySelectorAll(".tab-panel");

      tabs.forEach(function (tab) {
        tab.addEventListener("click", function () {
          var targetId = tab.getAttribute("aria-controls");
          tabs.forEach(function (t) {
            t.setAttribute("aria-selected", t === tab ? "true" : "false");
          });
          panels.forEach(function (panel) {
            panel.classList.toggle("active", panel.id === targetId);
          });
        });
      });
    })();
  </script>
</body>
</html>`;
}
