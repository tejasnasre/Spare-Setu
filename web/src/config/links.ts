export interface DownloadConfig {
  label: string;
  /**
   * Paste a hosted URL (e.g. GitHub Release) or a local path under `web/public/downloads/`
   * such as `/downloads/SpareSetu-DataBridge-Setup.exe`.
   */
  url: string;
  fileName: string;
  platform: string;
  highlights: string[];
}

export const SITE_LINKS = {
  whatWeBuiltAnchor: "#what-we-built",
  demoVideoAnchor: "#demo-video",
  downloadsAnchor: "#downloads",
  /**
   * Paste your YouTube video URL (watch?v=..., youtu.be/..., or embed/...) here.
   * Leave blank until the video is published.
   */
  youtubeVideoUrl: "https://youtu.be/wJ1ogS7bBLw?si=owOhJ03pPN76xQNr",
  appDownload: {
    label: "Download Spare Setu App",
    url: "https://github.com/tejasnasre/Spare-Setu/releases/download/mobile-app-android/Spare-Setu.apk",
    fileName: "spare-setu-app.apk",
    platform: "Android 10+ (APK) · Expo React Native",
    highlights: [
      "Raise line-down requests in under 60 seconds with photo or voice note",
      "5-best-first supplier routing, ISO bearing substitute check, live rider map",
      "Full UI in English, Marathi (मराठी), and Hindi (हिन्दी)",
    ],
  } satisfies DownloadConfig,
  dataBridgeDownload: {
    label: "Download DataBridge (.exe)",
    url: "https://github.com/tejasnasre/Spare-Setu/releases/download/databridge/SpareSetu-DataBridge-Setup.exe",
    fileName: "SpareSetu-DataBridge-Setup.exe",
    platform: "Windows 10 / 11 (64-bit) · PySide6 Desktop",
    highlights: [
      "Reads .xlsx and .xlsm sheets without altering your original file format",
      "Auto-maps arbitrary Excel headers and mints stable INV-000001 IDs in SQLite",
      "Optional macro-safe write-back with automatic backup before saving",
    ],
  } satisfies DownloadConfig,
} as const;

export function isConfiguredUrl(url: string): boolean {
  const trimmed = url.trim();
  return trimmed.length > 0 && !trimmed.includes("YOUR_");
}

export function getYouTubeVideoId(rawUrl: string): string | null {
  if (!isConfiguredUrl(rawUrl)) return null;
  const trimmed = rawUrl.trim();
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{11})/,
    /^([A-Za-z0-9_-]{11})$/,
  ];
  for (const pattern of patterns) {
    const match = trimmed.match(pattern);
    if (match?.[1]) {
      return match[1];
    }
  }
  return null;
}

export function getYouTubeEmbedUrl(rawUrl: string): string | null {
  const id = getYouTubeVideoId(rawUrl);
  return id ? `https://www.youtube-nocookie.com/embed/${id}?rel=0` : null;
}

export function getYouTubeThumbnailUrl(rawUrl: string): string | null {
  const id = getYouTubeVideoId(rawUrl);
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
}
