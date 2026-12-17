import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { router, Stack, useIsFocused, useLocalSearchParams } from "expo-router";
import { Camera, useCameraDevice, useCameraPermission, type CameraRef } from "react-native-vision-camera";
import { useBarcodeScannerOutput, type Barcode } from "react-native-vision-camera-barcode-scanner";
import { Button, Icon, Text } from "@/components/ui";
import { PART_LABEL_FORMATS, partCodeFromScan, productIdFromScan } from "@/lib/barcode";
import { useAppActive } from "@/lib/use-app-active";
import { useInventoryDraftStore } from "@/stores/inventory-draft";
import { useAppTheme } from "@/theme";
import { useTranslation } from "@/lib/i18n";
import { num } from "@/lib/format";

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
  const tr = useTranslation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isFocused = useIsFocused();
  const appActive = useAppActive();
  const { hasPermission, canRequestPermission, requestPermission } = useCameraPermission();
  const device = useCameraDevice("back");
  const { for: forParam } = useLocalSearchParams<{ for?: string }>();
  const inventoryMode = forParam === "inventory";

  const [torch, setTorch] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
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
    // A product QR carries our deep link; open that listing straight away (stock scanning ignores it).
    const productId = productIdFromScan(raw);
    if (productId) {
      if (inventoryMode) return;
      handled.current = true;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace(`/product/${productId}`);
      return;
    }
    const code = partCodeFromScan(raw);
    if (!code) return;
    handled.current = true;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (inventoryMode) {
      setCodes((prev) => (prev.includes(code) ? prev : [...prev, code]));
      // Re-arm after a short pause so the same label isn't added repeatedly while aiming at it.
      setTimeout(() => {
        handled.current = false;
      }, 1000);
      return;
    }
    router.replace({ pathname: "/search", params: { q: code } });
  }, [inventoryMode]);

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
        <Text variant="heading">{tr("scan.cameraAccessNeeded")}</Text>
        <Text color="muted" style={{ textAlign: "center" }}>
          {tr("scan.cameraAccessBody")}
        </Text>
        <Button
          title={canRequestPermission ? tr("scan.allowCamera") : tr("scan.openSettings")}
          onPress={() => (canRequestPermission ? requestPermission() : Linking.openSettings())}
        />
      </View>
    );
  }

  if (!device) {
    return (
      <View style={[styles.center, { backgroundColor: t.colors.background, gap: t.spacing.md, padding: t.spacing.xl }]}>
        <Stack.Screen options={{ headerShown: false }} />
        <Text color="muted">{tr("scan.noCamera")}</Text>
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
          <Pressable accessibilityLabel={tr("scan.closeScannerA11y")} hitSlop={10} onPress={() => router.back()} style={styles.circle}>
            <Icon name="close" size={22} tint="#fff" />
          </Pressable>
          <Text variant="heading" style={{ color: "#fff" }}>
            {inventoryMode ? tr("scan.scanStock") : tr("scan.scanCode")}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={torch ? tr("scan.torchOffA11y") : tr("scan.torchOnA11y")}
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
              {inventoryMode ? tr("scan.hintInventory") : tr("scan.hintSearch")}
            </Text>
          </View>
          {error ? (
            <View style={[styles.hint, { marginTop: t.spacing.sm }]}>
              <Text variant="caption" style={{ color: "#fff", textAlign: "center" }}>
                {tr("scan.scannerError", { error })}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={[styles.bottom, { paddingBottom: insets.bottom + t.spacing.xl }]}>
          {inventoryMode && codes.length > 0 && (
            <View style={{ gap: 10, padding: 12, borderRadius: 16, backgroundColor: "rgba(0,0,0,0.6)" }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text variant="label" style={{ color: "#fff" }}>
                  {tr(codes.length === 1 ? "scan.codesScanned_one" : "scan.codesScanned_other", { count: num(codes.length) })}
                </Text>
                <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setCodes([])}>
                  <Text variant="caption" style={{ color: "#fff" }}>
                    {tr("scan.clear")}
                  </Text>
                </Pressable>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {codes.map((c) => (
                  <View key={c} style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.18)" }}>
                    <Text variant="caption" style={{ color: "#fff" }}>
                      {c}
                    </Text>
                  </View>
                ))}
              </ScrollView>
              <Button
                title={tr(codes.length === 1 ? "scan.reviewItems_one" : "scan.reviewItems_other", { count: num(codes.length) })}
                onPress={() => {
                  useInventoryDraftStore.getState().setDrafts(
                    codes.map((code) => ({ title: code, rawPartNumber: code, quantity: 1 })),
                    "photo",
                  );
                  router.replace("/inventory/review");
                }}
              />
            </View>
          )}
          <Button
            title={inventoryMode ? tr("scan.addManuallyInstead") : tr("scan.typeCodeInstead")}
            variant="secondary"
            onPress={() => router.replace(inventoryMode ? "/inventory/new" : "/search")}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr("scan.readFromPhotoA11y")}
            onPress={() => router.replace(inventoryMode ? { pathname: "/ocr", params: { for: "inventory" } } : "/ocr")}
            hitSlop={8}
          >
            <Text variant="label" style={{ color: "#fff", textAlign: "center" }}>
              {tr("scan.readFromPhoto")}
            </Text>
          </Pressable>
          {!inventoryMode && (
            <Pressable accessibilityRole="button" accessibilityLabel={tr("scan.findByPhotoA11y")} onPress={() => router.replace("/photo-search")} hitSlop={8}>
              <Text variant="label" style={{ color: "#fff", textAlign: "center" }}>
                {tr("scan.findByPhoto")}
              </Text>
            </Pressable>
          )}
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
