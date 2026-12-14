import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { router, Stack, useIsFocused } from "expo-router";
import { Camera, useCameraDevice, useCameraPermission, type CameraRef } from "react-native-vision-camera";
import { useBarcodeScannerOutput, type Barcode } from "react-native-vision-camera-barcode-scanner";
import { Button, Icon, Text } from "@/components/ui";
import { PART_LABEL_FORMATS, partCodeFromScan } from "@/lib/barcode";
import { useAppActive } from "@/lib/use-app-active";
import { useAppTheme } from "@/theme";

const RETICLE_MIN = 220;
const CORNER = 28;

/**
 * In-app scanner: our own camera, our own overlay — same flow as e-DUKAAN's
 * "scan the QR printed on the part packing", but local. A hit goes straight to
 * search with the decoded part number. When the label has no readable code the
 * user can fall back to typing or OCR instead of leaving empty-handed.
 */
export default function ScanScreen() {
  const t = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isFocused = useIsFocused();
  const appActive = useAppActive();
  const { hasPermission, canRequestPermission, requestPermission } = useCameraPermission();
  const device = useCameraDevice("back");

  const [torch, setTorch] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handled = useRef(false);
  const cameraRef = useRef<CameraRef>(null);

  useEffect(() => {
    if (!hasPermission && canRequestPermission) requestPermission();
  }, [hasPermission, canRequestPermission, requestPermission]);

  // Coming back to the screen (e.g. from search) should arm the scanner again.
  useEffect(() => {
    if (isFocused) handled.current = false;
  }, [isFocused]);

  const onBarcodeScanned = useCallback((barcodes: Barcode[]) => {
    if (handled.current) return;
    const raw = barcodes.map((b) => b.rawValue ?? b.displayValue ?? "").find((value) => value.trim().length > 0);
    if (!raw) return;
    const code = partCodeFromScan(raw);
    if (!code) return;
    handled.current = true;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.replace({ pathname: "/search", params: { q: code } });
  }, []);

  const scannerOutput = useBarcodeScannerOutput({
    barcodeFormats: PART_LABEL_FORMATS,
    onBarcodeScanned,
    onError: (cause) => setError(cause.message),
  });

  // Imperative torch: the declarative `torchMode` prop also fires during session
  // teardown, which throws "Camera is not active" from CameraX. Once the preview is
  // up a controller exists, so a tap always lands on a live session.
  const toggleTorch = () => {
    const next = !torch;
    setTorch(next);
    const controller = cameraRef.current?.controller;
    if (controller) void controller.setTorchMode(next ? "on" : "off").catch(() => {});
  };

  const reticle = Math.max(RETICLE_MIN, Math.round(width * 0.72));

  if (!hasPermission) {
    return (
      <View style={[styles.center, { backgroundColor: t.colors.background, gap: t.spacing.md, padding: t.spacing.xl }]}>
        <Stack.Screen options={{ headerShown: false }} />
        <Icon name="qr" size={40} color="muted" />
        <Text variant="heading">Camera access needed</Text>
        <Text color="muted" style={{ textAlign: "center" }}>
          Allow camera access to scan barcodes and QR codes on part labels.
        </Text>
        <Button
          title={canRequestPermission ? "Allow camera" : "Open settings"}
          onPress={() => (canRequestPermission ? requestPermission() : Linking.openSettings())}
        />
      </View>
    );
  }

  if (!device) {
    return (
      <View style={[styles.center, { backgroundColor: t.colors.background, gap: t.spacing.md, padding: t.spacing.xl }]}>
        <Stack.Screen options={{ headerShown: false }} />
        <Text color="muted">No camera available on this device.</Text>
      </View>
    );
  }

  return (
    <View style={styles.fill}>
      <Stack.Screen options={{ headerShown: false, statusBarStyle: "light" }} />
      <Camera
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        device={device}
        isActive={isFocused && appActive}
        outputs={[scannerOutput]}
        enableNativeZoomGesture
        enableNativeTapToFocusGesture
      />
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <View style={[styles.topBar, { paddingTop: insets.top + t.spacing.sm }]}>
          <Pressable accessibilityLabel="Close scanner" hitSlop={10} onPress={() => router.back()} style={styles.circle}>
            <Icon name="close" size={22} tint="#fff" />
          </Pressable>
          <Text variant="heading" style={{ color: "#fff" }}>
            Scan code
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={torch ? "Turn light off" : "Turn light on"}
            accessibilityState={{ selected: torch }}
            hitSlop={10}
            onPress={toggleTorch}
            style={[styles.circle, torch && { backgroundColor: t.colors.accent }]}
          >
            <Icon name="bolt" size={20} tint="#fff" />
          </Pressable>
        </View>

        <View style={styles.middle} pointerEvents="none">
          <View style={{ width: reticle, height: reticle }}>
            <View style={[styles.corner, styles.topLeft]} />
            <View style={[styles.corner, styles.topRight]} />
            <View style={[styles.corner, styles.bottomLeft]} />
            <View style={[styles.corner, styles.bottomRight]} />
            <View style={[styles.reticleLine, { backgroundColor: t.colors.accent }]} />
          </View>
          <View style={[styles.hint, { marginTop: t.spacing.xl }]}>
            <Text variant="label" style={{ color: "#fff", textAlign: "center" }}>
              Point at the barcode or QR on the part label
            </Text>
          </View>
          {error ? (
            <View style={[styles.hint, { marginTop: t.spacing.sm }]}>
              <Text variant="caption" style={{ color: "#fff", textAlign: "center" }}>
                Scanner error: {error}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={[styles.bottom, { paddingBottom: insets.bottom + t.spacing.xl }]}>
          <Button title="Type the code instead" variant="secondary" onPress={() => router.replace("/search")} />
          <Pressable accessibilityRole="button" accessibilityLabel="Read the label from a photo instead" onPress={() => router.replace("/ocr")} hitSlop={8}>
            <Text variant="label" style={{ color: "#fff", textAlign: "center" }}>
              No code? Read the label from a photo
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: "#000" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  circle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  middle: { flex: 1, alignItems: "center", justifyContent: "center" },
  corner: { position: "absolute", width: CORNER, height: CORNER, borderColor: "#fff" },
  topLeft: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 12 },
  topRight: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 12 },
  bottomLeft: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 12 },
  bottomRight: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 12 },
  reticleLine: { position: "absolute", left: 12, right: 12, top: "50%", height: 2, opacity: 0.8 },
  hint: { backgroundColor: "rgba(0,0,0,0.55)", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  bottom: { paddingHorizontal: 24, gap: 14 },
});
