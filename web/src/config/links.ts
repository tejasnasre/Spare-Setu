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
    url: "https://github.com/tejasnasre/Spare-Setu/releases/download/new-apk/application-3f9a73c1-928f-41d8-9f67-64c04213f9d1.apk",
    platform: "APK for Android 10 or newer",
  } satisfies DownloadConfig,
  dataBridgeDownload: {
    label: "Download DataBridge",
    url: "https://github.com/tejasnasre/Spare-Setu/releases/download/databridge/SpareSetu-DataBridge-Setup.exe",
    platform: "For 64-bit Windows 10 or 11",
  } satisfies DownloadConfig,
} as const;

/** Shared demo accounts on production. Public on purpose: never list staff (admin, verifier) accounts here. */
export const TEST_LOGINS = {
  password: "YourPass123",
  accounts: [
    { role: "Factory owner", email: "rajesh@hingnaworks.test" },
    { role: "Parts dealer", email: "amit@nagpurbearings.test" },
    { role: "Repair shop", email: "manoj@motorrepair.test" },
  ],
} as const;
