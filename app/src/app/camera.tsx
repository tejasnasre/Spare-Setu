import { useEffect, useState } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Camera, useCameraDevice, useCameraPermission, usePhotoOutput } from "react-native-vision-camera";
import { Button, Icon, Screen, ScreenHeader, Text } from "@/components/ui";
import { useCaptureStore } from "@/stores/capture";
import { useAppTheme } from "@/theme";

export default function CameraScreen() {
  const t = useAppTheme();
  const insets = useSafeAreaInsets();
  const { target } = useLocalSearchParams<{ target?: string }>();
  const { hasPermission, canRequestPermission, requestPermission } = useCameraPermission();
  const device = useCameraDevice("back");
  // Always output JPEG so the upload MIME type is predictable across devices.
  const photoOutput = usePhotoOutput({ containerFormat: "jpeg" });
  const [photoPath, setPhotoPath] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);

  useEffect(() => {
    if (!hasPermission && canRequestPermission) requestPermission();
  }, [hasPermission, canRequestPermission, requestPermission]);

  const takePhoto = async () => {
    setCapturing(true);
    try {
      const { filePath } = await photoOutput.capturePhotoToFile({}, {});
      setPhotoPath(filePath); // plain path, not a file:// URL
    } catch (e) {
      console.warn("Capture failed", e);
    } finally {
      setCapturing(false);
    }
  };

  const usePhoto = () => {
    if (!photoPath) return;
    const uri = photoPath.startsWith("file://") ? photoPath : `file://${photoPath}`;
    useCaptureStore.getState().finish({
      target: target ?? "any",
      kind: "photo",
      uri,
      name: `photo-${Date.now()}.jpg`,
      mimeType: "image/jpeg",
    });
    router.back();
  };

  if (!hasPermission) {
    return (
      <Screen header={<ScreenHeader title="Camera" />} style={styles.center}>
        <Text variant="heading">Camera access needed</Text>
        <Text color="muted" style={{ textAlign: "center" }}>
          Allow camera access to take photos of spare parts, labels and registers.
        </Text>
        <Button
          title={canRequestPermission ? "Allow camera" : "Open settings"}
          onPress={() => (canRequestPermission ? requestPermission() : Linking.openSettings())}
        />
      </Screen>
    );
  }

  if (!device) {
    return (
      <Screen header={<ScreenHeader title="Camera" />} style={styles.center}>
        <Text color="muted">No camera available on this device.</Text>
      </Screen>
    );
  }

  if (photoPath) {
    return (
      <Screen header={<ScreenHeader title="Photo" />} style={{ gap: t.spacing.lg }}>
        <Image source={{ uri: photoPath.startsWith("file://") ? photoPath : `file://${photoPath}` }} style={{ flex: 1, borderRadius: t.radius.lg }} contentFit="cover" />
        <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
          <Button title="Retake" variant="secondary" onPress={() => setPhotoPath(null)} style={{ flex: 1 }} />
          <Button title="Use photo" onPress={usePhoto} style={{ flex: 1 }} />
        </View>
      </Screen>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#000" }}>
      <Camera
        style={StyleSheet.absoluteFill}
        device={device}
        isActive={hasPermission}
        outputs={[photoOutput]}
        enableNativeZoomGesture
        enableNativeTapToFocusGesture
      />
      <Pressable
        accessibilityLabel="Close camera"
        hitSlop={10}
        onPress={() => router.back()}
        style={[styles.close, { top: insets.top + t.spacing.sm }]}
      >
        <Icon name="close" size={22} tint="#fff" />
      </Pressable>
      <View style={[styles.controls, { paddingBottom: t.spacing["3xl"] }]}>
        <Button title="Take photo" size="lg" loading={capturing} onPress={takePhoto} style={{ minWidth: 180 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center", gap: 12 },
  controls: { position: "absolute", bottom: 0, left: 0, right: 0, alignItems: "center" },
  close: {
    position: "absolute",
    left: 16,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.45)",
  },
});
