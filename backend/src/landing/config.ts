/**
 * Editable links and release labels for the Spare Setu landing page.
 * Replace the placeholder URLs below before deploying to production.
 */
export const LANDING_LINKS = {
  /** Paste a YouTube watch, share, or embed URL (e.g. https://youtu.be/VIDEO_ID). */
  youtubeUrl: "https://www.youtube.com/watch?v=YOUR_VIDEO_ID",

  /** Direct download URL for the Spare Setu Android APK (e.g. GitHub Release or EAS link). */
  appDownloadUrl: "https://example.com/downloads/spare-setu-app.apk",
  appVersion: "v1.0.0 · Android APK",

  /** Direct download URL for the DataBridge Windows executable (.exe). */
  dataBridgeDownloadUrl: "https://example.com/downloads/SpareSetu-DataBridge-Setup.exe",
  dataBridgeVersion: "v1.0.0 · Windows 10/11 (.exe)",
} as const;
