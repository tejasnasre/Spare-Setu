import { useEffect, useState } from "react";
import { AppState, Linking, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { Stack, useIsFocused } from "expo-router";
import { Camera, useCameraDevice, useCameraPermission, usePhotoOutput } from "react-native-vision-camera";
import { Button, Screen, Text } from "@/components/ui";
import { useAppTheme } from "@/theme";

function useAppActive() {
  const [active, setActive] = useState(AppState.currentState === "active");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setActive(s === "active"));
    return () => sub.remove();
  }, []);
  return active;
}

export default function CameraScreen() {
  const t = useAppTheme();
  const { hasPermission, canRequestPermission, requestPermission } = useCameraPermission();
  const device = useCameraDevice("back");
  const photoOutput = usePhotoOutput();
  const isFocused = useIsFocused();
  const appActive = useAppActive();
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

  if (!hasPermission) {
    return (
      <Screen style={styles.center}>
        <Stack.Screen options={{ title: "Camera" }} />
        <Text variant="heading">Camera access needed</Text>
        <Text color="muted" style={{ textAlign: "center" }}>
          Allow camera access to take photos of spare parts.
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
      <Screen style={styles.center}>
        <Text color="muted">No camera available on this device.</Text>
      </Screen>
    );
  }

  if (photoPath) {
    return (
      <Screen style={{ gap: t.spacing.lg }}>
        <Stack.Screen options={{ title: "Photo" }} />
        <Image source={{ uri: `file://${photoPath}` }} style={{ flex: 1, borderRadius: t.radius.lg }} contentFit="cover" />
        <Button title="Retake" variant="secondary" onPress={() => setPhotoPath(null)} />
      </Screen>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#000" }}>
      <Stack.Screen options={{ title: "Camera", headerTransparent: true, headerTintColor: "#fff" }} />
      <Camera
        style={StyleSheet.absoluteFill}
        device={device}
        isActive={isFocused && appActive}
        outputs={[photoOutput]}
        enableNativeZoomGesture
        enableNativeTapToFocusGesture
      />
      <View style={[styles.controls, { paddingBottom: t.spacing["3xl"] }]}>
        <Button title="Take photo" size="lg" loading={capturing} onPress={takePhoto} style={{ minWidth: 180 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center", gap: 12 },
  controls: { position: "absolute", bottom: 0, left: 0, right: 0, alignItems: "center" },
});
