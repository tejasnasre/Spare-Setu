import { useEffect, useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { Canvas, Circle, ColorMatrix, Fill, FractalNoise, LinearGradient, RadialGradient, vec } from "@shopify/react-native-skia";
import { cancelAnimation, Easing, useDerivedValue, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";

/** Warm orange, three close stops so the blend reads as one smooth wash rather than two colours. */
const ORANGE = ["#F6AC5E", "#EC8A3E", "#DA621F"];
/** Soft light that drifts across the card. */
const GLOW = ["rgba(255,206,150,0.32)", "rgba(255,205,150,0)"];

// Collapse the coloured noise to grey (red channel → rgb) with full alpha, so the grain only shifts brightness.
const MONO = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1];

export type GrainFillProps = {
  /** Gradient stops, light (top-right) → deep (bottom-left). */
  colors?: string[];
  /** Highlight colour pair (centre → transparent edge). */
  glow?: [string, string];
  /** 0–1 strength of the paper grain. */
  grain?: number;
  /** Drift the light slowly. Off automatically when the OS asks for reduced motion. */
  animated?: boolean;
  /** Milliseconds for one sweep (it then eases back). */
  duration?: number;
};

/**
 * Paper-grain gradient that fills its parent (absolutely positioned), with a soft light
 * drifting across it. The parent needs `overflow: "hidden"` + a borderRadius to clip.
 * One small canvas; keep it to a hero card or two, never inside lists.
 */
export function GrainFill({ colors = ORANGE, glow = GLOW as [string, string], grain = 0.3, animated = true, duration = 7000 }: GrainFillProps) {
  const reduceMotion = useReducedMotion();
  const run = animated && !reduceMotion;
  const [size, setSize] = useState({ w: 0, h: 0 });
  const p = useSharedValue(0.5);

  useEffect(() => {
    if (!run) return;
    p.value = 0;
    p.value = withRepeat(withTiming(1, { duration, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(p);
  }, [run, duration, p]);

  const { w, h } = size;
  // The light drifts along the top edge, right → left, and back.
  const glowCenter = useDerivedValue(() => vec(w * (0.9 - 0.6 * p.value), h * (0.1 + 0.2 * p.value)));
  // Mostly top → bottom (light → deep, like the reference), leaning a little as the light moves.
  const start = useDerivedValue(() => vec(w * (0.65 + 0.2 * p.value), 0));
  const end = useDerivedValue(() => vec(w * (0.35 - 0.2 * p.value), h));
  const r = Math.max(w, h) * 0.6;

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width !== w || height !== h) setSize({ w: width, h: height });
  };

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={onLayout}>
      {w > 0 && (
        <Canvas style={{ width: w, height: h }}>
          <Fill>
            <LinearGradient start={start} end={end} colors={colors} />
          </Fill>
          <Circle c={glowCenter} r={r}>
            <RadialGradient c={glowCenter} r={r} colors={glow} />
          </Circle>
          {/* ~1 cycle per dp: fine grain without the moiré that higher frequencies alias into. */}
          <Fill blendMode="softLight" opacity={grain}>
            <FractalNoise freqX={1.1} freqY={1.1} octaves={1} />
            <ColorMatrix matrix={MONO} />
          </Fill>
        </Canvas>
      )}
    </View>
  );
}
