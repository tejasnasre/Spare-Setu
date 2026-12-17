import { useEffect, useState } from "react";
import { Pressable, View, type LayoutChangeEvent } from "react-native";
import * as Haptics from "expo-haptics";
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, Text, type IconName } from "@/components/ui";
import { useAppTheme } from "@/theme";
import { fontFamilyForWeight } from "@/theme/fonts";

export type TabSpec = { name: string; title: string; icon: IconName; badge?: number; primary?: boolean };

type Props = {
  tabs: TabSpec[];
  activeName: string;
  onPress: (name: string, focused: boolean) => void;
  devanagari: boolean;
};

const INK = "#000000"; // accentForeground: black reads on amber in both schemes.
const PILL_W = 56;
const PILL_H = 32;
/** How far the raised Request disc rises above the bar. Sticky bottom bars in tab screens pad by this. */
export const TAB_BAR_OVERHANG = 62 - PILL_H;
const SPRING = { damping: 18, stiffness: 220, mass: 0.6 };

/**
 * Amber bottom bar. A black pill slides under the active tab; the primary tab (Request) is a
 * raised black disc sitting in a notch cut from the screen background. No ripples or shadows:
 * feedback is a small scale bounce plus a selection haptic. Colors don't change with the scheme
 * because the bar is always amber.
 */
export function AmberTabBar({ tabs, activeName, onPress, devanagari }: Props) {
  const t = useAppTheme();
  const insets = useSafeAreaInsets();
  const [width, setWidth] = useState(0);
  const slot = tabs.length ? width / tabs.length : 0;
  const activeIndex = Math.max(0, tabs.findIndex((tab) => tab.name === activeName));
  const primaryActive = tabs[activeIndex]?.primary ?? false;

  const x = useSharedValue(0);
  const pillOpacity = useSharedValue(0);
  useEffect(() => {
    if (!slot) return;
    const target = activeIndex * slot + (slot - PILL_W) / 2;
    // First layout: jump into place instead of sliding in from the left edge.
    x.value = pillOpacity.value === 0 ? target : withSpring(target, SPRING);
    pillOpacity.value = withTiming(primaryActive ? 0 : 1, { duration: 150 });
  }, [activeIndex, slot, primaryActive, x, pillOpacity]);
  const pillStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }], opacity: pillOpacity.value }));

  return (
    // Wrapper paints the screen background so the bar's rounded corners and the notch read as cut-outs.
    <View style={{ backgroundColor: t.colors.background }}>
      <View
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        style={{
          flexDirection: "row",
          backgroundColor: t.colors.accent,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
          paddingTop: 10,
          paddingBottom: Math.max(insets.bottom, 8) + 4,
        }}
      >
        <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 10, left: 0, width: PILL_W, height: PILL_H, borderRadius: PILL_H / 2, backgroundColor: INK }, pillStyle]} />
        {tabs.map((tab, i) => (
          <TabItem key={tab.name} tab={tab} focused={i === activeIndex} devanagari={devanagari} notchColor={t.colors.background} accent={t.colors.accent} onPress={() => onPress(tab.name, i === activeIndex)} />
        ))}
      </View>
    </View>
  );
}

function TabItem({ tab, focused, devanagari, notchColor, accent, onPress }: { tab: TabSpec; focused: boolean; devanagari: boolean; notchColor: string; accent: string; onPress: () => void }) {
  const scale = useSharedValue(1);
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  const label = (
    <Text
      numberOfLines={1}
      style={{ color: INK, fontSize: 11, marginTop: 4, opacity: focused ? 1 : 0.72, fontFamily: fontFamilyForWeight(focused ? "700" : "500", devanagari) }}
    >
      {tab.title}
    </Text>
  );

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={tab.badge ? `${tab.title}, ${tab.badge}` : tab.title}
      onPressIn={() => scale.set(withTiming(0.86, { duration: 90 }))}
      onPressOut={() => scale.set(withSpring(1, { damping: 9, stiffness: 320 }))}
      onPress={() => {
        if (!focused) void Haptics.selectionAsync();
        onPress();
      }}
      style={{ flex: 1, alignItems: "center" }}
    >
      {tab.primary ? (
        <>
          {/* Raised disc; the thick ring in the screen background colour reads as a notch in the bar. */}
          <Animated.View
            style={[
              { marginTop: -TAB_BAR_OVERHANG, width: 62, height: 62, borderRadius: 31, borderWidth: 5, borderColor: notchColor, backgroundColor: INK, alignItems: "center", justifyContent: "center" },
              iconStyle,
            ]}
          >
            <Icon name="plus" size={28} tint={accent} />
          </Animated.View>
          {label}
        </>
      ) : (
        <>
          <Animated.View style={[{ height: PILL_H, width: PILL_W, alignItems: "center", justifyContent: "center" }, iconStyle]}>
            <Icon name={tab.icon} size={22} tint={focused ? accent : INK} />
            {!!tab.badge && (
              <View style={{ position: "absolute", top: -3, right: 6, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: "#FFFFFF", borderWidth: 1.5, borderColor: INK, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ color: INK, fontSize: 10, lineHeight: 12, fontFamily: fontFamilyForWeight("700", devanagari) }}>{tab.badge > 99 ? "99+" : tab.badge}</Text>
              </View>
            )}
          </Animated.View>
          {label}
        </>
      )}
    </Pressable>
  );
}
