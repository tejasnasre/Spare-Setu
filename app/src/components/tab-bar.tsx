import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import * as Haptics from "expo-haptics";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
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
const PAD_TOP = 6;
const ICON_BOX = 28; // icon row height
const CORNER = 22; // bar's top corner radius

// Request disc + the notch carved around it.
const DISC = 50;
const DISC_CENTER_Y = 2; // disc centre, measured down from the bar's top edge
const NOTCH_GAP = 5; // amber-free gap between disc and notch wall
const NOTCH_R = DISC / 2 + NOTCH_GAP;
const NOTCH_DEPTH = DISC_CENTER_Y + NOTCH_R;
const NOTCH_EASE = 16; // how far the curve eases into the flat top edge on each side

/** How far the raised Request disc rises above the bar. Sticky bottom bars in tab screens pad by this. */
export const TAB_BAR_OVERHANG = DISC / 2 - DISC_CENTER_Y;
// Calm, no-overshoot motion: a quick ease-out slide, and a small press dip that settles without bouncing.
const SLIDE = { duration: 240, easing: Easing.out(Easing.cubic) };
const PRESS_IN = { duration: 80, easing: Easing.out(Easing.quad) };
const PRESS_OUT = { duration: 160, easing: Easing.out(Easing.quad) };

/** Active-tab marker: a short black tab hanging from the bar's top edge above the icon. */
const MARK = { w: 26, h: 4 };

/**
 * Bar outline: rounded top corners and a smooth notch under the primary tab. Each half of the
 * notch is one cubic curve that leaves the top edge flat and arrives flat at the bottom, so
 * there are no corners where the notch meets the bar.
 */
function barPath(w: number, h: number, cx: number | null) {
  const top = cx == null
    ? `L ${w - CORNER} 0`
    : [
        `L ${cx - NOTCH_R - NOTCH_EASE} 0`,
        `C ${cx - NOTCH_R + 4} 0, ${cx - NOTCH_R + 2} ${NOTCH_DEPTH}, ${cx} ${NOTCH_DEPTH}`,
        `C ${cx + NOTCH_R - 2} ${NOTCH_DEPTH}, ${cx + NOTCH_R - 4} 0, ${cx + NOTCH_R + NOTCH_EASE} 0`,
        `L ${w - CORNER} 0`,
      ].join(" ");
  return `M 0 ${CORNER} Q 0 0 ${CORNER} 0 ${top} Q ${w} 0 ${w} ${CORNER} L ${w} ${h} L 0 ${h} Z`;
}

/**
 * Amber bottom bar in light mode; a dark surface with amber accents in dark mode. A short
 * marker slides along the top edge to the active tab; the primary tab (Request) is a raised
 * disc resting in a curved notch. No ripples or shadows: feedback is a small scale bounce
 * plus a selection haptic.
 */
export function AmberTabBar({ tabs, activeName, onPress, devanagari }: Props) {
  const t = useAppTheme();
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const slot = tabs.length ? size.w / tabs.length : 0;
  const activeIndex = Math.max(0, tabs.findIndex((tab) => tab.name === activeName));
  const primaryIndex = tabs.findIndex((tab) => tab.primary);
  const primaryActive = activeIndex === primaryIndex;

  const x = useSharedValue(0);
  const markOpacity = useSharedValue(0);
  useEffect(() => {
    if (!slot) return;
    const target = activeIndex * slot + (slot - MARK.w) / 2;
    // First layout: jump into place instead of sliding in from the left edge.
    x.value = markOpacity.value === 0 ? target : withTiming(target, SLIDE);
    markOpacity.value = withTiming(primaryActive ? 0 : 1, { duration: 150 });
  }, [activeIndex, slot, primaryActive, x, markOpacity]);
  const markStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }], opacity: markOpacity.value }));
  const dark = t.scheme === "dark";
  const barFill = dark ? t.colors.surface : t.colors.accent;
  const markColor = dark ? t.colors.accent : INK;
  const activeColor = dark ? t.colors.accent : INK;
  const inactiveColor = dark ? t.colors.muted : INK;
  const discColor = dark ? t.colors.accent : INK;
  const discIconColor = dark ? t.colors.accentForeground : t.colors.accent;
  const badgeBg = dark ? t.colors.accent : INK;
  const badgeText = dark ? t.colors.accentForeground : "#FFFFFF";

  return (
    <View
      onLayout={(e: LayoutChangeEvent) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      style={{ flexDirection: "row", paddingTop: PAD_TOP, paddingBottom: insets.bottom > 0 ? insets.bottom : 8, backgroundColor: t.colors.background }}
    >
      {size.w > 0 && (
        <Svg width={size.w} height={size.h} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Path d={barPath(size.w, size.h, primaryIndex >= 0 ? (primaryIndex + 0.5) * slot : null)} fill={barFill} />
        </Svg>
      )}
      <Animated.View
        pointerEvents="none"
        style={[{ position: "absolute", top: 0, left: 0, width: MARK.w, height: MARK.h, borderBottomLeftRadius: 3, borderBottomRightRadius: 3, backgroundColor: markColor }, markStyle]}
      />
      {tabs.map((tab, i) => (
        <TabItem
          key={tab.name}
          tab={tab}
          focused={i === activeIndex}
          devanagari={devanagari}
          colors={{ active: activeColor, inactive: inactiveColor, inactiveOpacity: dark ? 1 : 0.7, disc: discColor, discIcon: discIconColor, badgeBg, badgeText }}
          onPress={() => onPress(tab.name, i === activeIndex)}
        />
      ))}
    </View>
  );
}

type TabColors = { active: string; inactive: string; inactiveOpacity: number; disc: string; discIcon: string; badgeBg: string; badgeText: string };

function TabItem({ tab, focused, devanagari, colors, onPress }: { tab: TabSpec; focused: boolean; devanagari: boolean; colors: TabColors; onPress: () => void }) {
  const scale = useSharedValue(1);
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const tint = focused ? colors.active : colors.inactive;

  const label = (
    <Text
      numberOfLines={1}
      style={{
        color: tint,
        fontSize: 11,
        lineHeight: 14,
        marginTop: 2,
        opacity: focused ? 1 : colors.inactiveOpacity,
        fontFamily: fontFamilyForWeight(focused ? "700" : "500", devanagari),
      }}
    >
      {tab.title}
    </Text>
  );

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={tab.badge ? `${tab.title}, ${tab.badge}` : tab.title}
      onPressIn={() => scale.set(withTiming(0.92, PRESS_IN))}
      onPressOut={() => scale.set(withTiming(1, PRESS_OUT))}
      onPress={() => {
        if (!focused) void Haptics.selectionAsync();
        onPress();
      }}
      style={{ flex: 1, alignItems: "center" }}
    >
      {tab.primary ? (
        <>
          {/* Same footprint as an icon row so its label lines up with the others. */}
          <View style={{ height: ICON_BOX, width: DISC, alignItems: "center" }}>
            <Animated.View
              style={[
                { position: "absolute", top: DISC_CENTER_Y - PAD_TOP - DISC / 2, width: DISC, height: DISC, borderRadius: DISC / 2, backgroundColor: colors.disc, alignItems: "center", justifyContent: "center" },
                iconStyle,
              ]}
            >
              <Icon name="plus" size={26} tint={colors.discIcon} />
            </Animated.View>
          </View>
          {label}
        </>
      ) : (
        <>
          <Animated.View style={[{ height: ICON_BOX, width: 52, alignItems: "center", justifyContent: "center" }, iconStyle]}>
            <Icon name={tab.icon} size={21} tint={tint} />
            {!!tab.badge && (
              <View style={{ position: "absolute", top: -4, right: 8, minWidth: 17, height: 17, paddingHorizontal: 4, borderRadius: 9, backgroundColor: colors.badgeBg, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ color: colors.badgeText, fontSize: 10, lineHeight: 12, fontFamily: fontFamilyForWeight("700", devanagari) }}>{tab.badge > 99 ? "99+" : tab.badge}</Text>
              </View>
            )}
          </Animated.View>
          {label}
        </>
      )}
    </Pressable>
  );
}
