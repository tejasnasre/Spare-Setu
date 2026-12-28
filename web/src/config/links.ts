export interface DownloadConfig {
  label: string;
  url: string;
  platform: string;
}

export const NAV_LINKS = [
  { label: "App", href: "#app" },
  { label: "DataBridge", href: "#databridge" },
  { label: "Video", href: "#video" },
  { label: "Download", href: "#download" },
] as const;

export const SITE_LINKS = {
  repositoryUrl: "https://github.com/tejasnasre/Spare-Setu",
  youtubeVideoUrl: "https://youtu.be/p_SFswUFSUg",
  appDownload: {
    label: "Download the app",
    url: "https://github.com/tejasnasre/Spare-Setu/releases/download/mobile-app-android/Spare-Setu.apk",
    platform: "APK for Android 10 or newer",
  } satisfies DownloadConfig,
  dataBridgeDownload: {
    label: "Download DataBridge",
    url: "https://github.com/tejasnasre/Spare-Setu/releases/download/databridge/SpareSetu-DataBridge-Setup.exe",
    platform: "For 64-bit Windows 10 or 11",
  } satisfies DownloadConfig,
} as const;
