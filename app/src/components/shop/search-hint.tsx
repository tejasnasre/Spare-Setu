import { useIsFocused } from "expo-router";
import { useReducedMotion } from "react-native-reanimated";
import AnimatedInput from "@/shared/components/animated-input-bar";
import { Text } from "@/components/ui";
import { isDevanagariLocale, useEffectiveLocale, useTranslation } from "@/lib/i18n";
import { useAppTheme } from "@/theme";
import { fontFamilyForWeight } from "@/theme/fonts";

// Real query shapes buyers type: bare part number, brand + type, brand + series. Kept short so
// they fit one line, and in Latin script because that's how part numbers and brands are printed.
const EXAMPLES = ["6205-2RS", "SKF bearing", "Schneider contactor", "Festo cylinder", "B42 V-belt"];

/**
 * Placeholder for Home's tap-to-search bar: cycles real example queries so first-time buyers
 * see they can search by part number, brand or part type. The full "Part number, name or brand"
 * hint is the static fallback and the bar's accessibility label; it's too long to animate on narrow phones.
 * Display only (the parent Pressable opens /search). Falls back to static text off-screen or with Reduce Motion, so the Home tab
 * doesn't keep animating while it's mounted in the background.
 */
export function SearchHint() {
  const t = useAppTheme();
  const tr = useTranslation();
  const focused = useIsFocused();
  const reduceMotion = useReducedMotion();
  const devanagari = isDevanagariLocale(useEffectiveLocale());
  const hint = tr("home.searchHint");

  if (!focused || reduceMotion)
    return (
      <Text color="muted" numberOfLines={1} style={{ flex: 1, fontSize: 15 }}>
        {hint}
      </Text>
    );

  return (
    <AnimatedInput
      placeholders={EXAMPLES}
      animationInterval={2800}
      editable={false}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      containerStyle={{ flex: 1, marginVertical: 0 }}
      inputWrapperStyle={{ paddingHorizontal: 0, paddingVertical: 0, minHeight: 0, height: 24, overflow: "hidden" }}
      placeholderStyle={[t.typography.body, { fontSize: 15, color: t.colors.muted, fontFamily: fontFamilyForWeight("400", devanagari) }]}
    />
  );
}
