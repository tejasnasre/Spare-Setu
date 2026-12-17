import { useReducedMotion } from "react-native-reanimated";
import { VerifiedShine } from "@/shared/components/verified-shine";
import { useTranslation } from "@/lib/i18n";
import { useAppTheme } from "@/theme";

/**
 * KYB-verified mark with a slow shine. For single, prominent spots (product seller row,
 * own profile) only. In lists, use the static <Icon name="verified" />, since a looping
 * animation per row costs frames on low-end Android.
 */
export function VerifiedBadge({ size = 16 }: { size?: number }) {
  const t = useAppTheme();
  const tr = useTranslation();
  const reduceMotion = useReducedMotion();
  return (
    <VerifiedShine
      size={size}
      color={t.colors.accent}
      checkColor={t.colors.accentForeground}
      duration={1400}
      delay={2600}
      paused={reduceMotion}
      label={tr("format.verStatus_verified")}
    />
  );
}
