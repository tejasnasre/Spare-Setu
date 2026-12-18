import type { ConfigContext, ExpoConfig } from "expo/config";

// google-services.json is gitignored, so EAS Build never receives it.
// On EAS it comes from the GOOGLE_SERVICES_JSON file env var (a path to the
// uploaded file); locally we fall back to the file in this folder.
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  android: {
    ...config.android,
    googleServicesFile:
      process.env.GOOGLE_SERVICES_JSON ?? "./google-services.json",
  },
});
