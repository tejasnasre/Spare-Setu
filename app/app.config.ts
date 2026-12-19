import type { ConfigContext, ExpoConfig } from "expo/config";

type PluginEntry = NonNullable<ExpoConfig["plugins"]>[number];

// Preview builds are internal APKs installed on real phones. Building all four
// ABIs plus R8 blew past the 45-min EAS build timeout, so preview builds only
// compile arm64-v8a (every modern Android phone) and skip minification.
// Development (emulators need x86_64) and production keep the defaults.
const isPreview = process.env.EAS_BUILD_PROFILE === "preview";

function withPreviewAndroidProps(plugins: PluginEntry[] = []): PluginEntry[] {
  if (!isPreview) return plugins;
  return plugins.map((entry) => {
    if (!Array.isArray(entry) || entry[0] !== "expo-build-properties") {
      return entry;
    }
    const [name, props = {}] = entry;
    return [
      name,
      {
        ...props,
        android: {
          ...props.android,
          buildArchs: ["arm64-v8a"],
          enableMinifyInReleaseBuilds: false,
          enableShrinkResourcesInReleaseBuilds: false,
        },
      },
    ];
  });
}

// google-services.json is committed in this folder (client config, not a
// secret) so EAS prebuild always finds it — including `eas build --local`,
// which copies the project to a temp dir. If the GOOGLE_SERVICES_JSON file
// env var is set (EAS cloud builders), it takes precedence.
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  plugins: withPreviewAndroidProps(config.plugins),
  android: {
    ...config.android,
    googleServicesFile:
      process.env.GOOGLE_SERVICES_JSON ?? "./google-services.json",
  },
});
