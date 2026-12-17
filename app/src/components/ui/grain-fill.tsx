import { useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { Canvas, ColorMatrix, Fill, FractalNoise, LinearGradient, vec } from "@shopify/react-native-skia";

/** Warm orange: lighter at the top-right, deeper toward the bottom-left. */
const ORANGE: [string, string] = ["#F0974A", "#DE6A24"];

// Collapse the coloured noise to grey (red channel → rgb) with full alpha, so the grain only shifts brightness.
const MONO = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1];

export type GrainFillProps = { colors?: [string, string]; grain?: number };

/**
 * Static paper-grain gradient that fills its parent (absolutely positioned).
 * The parent needs `overflow: "hidden"` + a borderRadius to clip the corners.
 */
export function GrainFill({ colors = ORANGE, grain = 0.22 }: GrainFillProps) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    if (w !== size.w || h !== size.h) setSize({ w, h });
  };
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={onLayout}>
      {size.w > 0 && (
        <Canvas style={{ width: size.w, height: size.h }}>
          <Fill>
            <LinearGradient start={vec(size.w, 0)} end={vec(0, size.h)} colors={colors} />
          </Fill>
          <Fill blendMode="overlay" opacity={grain}>
            <FractalNoise freqX={0.8} freqY={0.8} octaves={2} />
            <ColorMatrix matrix={MONO} />
          </Fill>
        </Canvas>
      )}
    </View>
  );
}
