import { useEffect } from "react";
import { ScrollView, View } from "react-native";
import { Image } from "expo-image";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { Button, Card, Icon, Text } from "@/components/ui";
import { enablePlaybackMode } from "@/lib/audio";
import type { RequestMedia } from "@/lib/types";
import { useAppTheme } from "@/theme";
import { useTranslation } from "@/lib/i18n";

const fmt = (seconds: number) => {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

function isAudio(m: RequestMedia) {
  return (m.mimeType ?? "").startsWith("audio/") || /\.(m4a|mp3|aac|wav|3gp|webm)(\?|$)/i.test(m.url);
}

/** Play a voice note attached to a request. */
export function VoiceNotePlayer({ url }: { url: string }) {
  const t = useAppTheme();
  const tr = useTranslation();
  const player = useAudioPlayer({ uri: url });
  const status = useAudioPlayerStatus(player);

  useEffect(() => {
    void enablePlaybackMode();
  }, []);

  const toggle = () => {
    if (status.playing) return player.pause();
    if (status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration)) player.seekTo(0);
    player.play();
  };

  return (
    <Card style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.md }}>
      <View style={{ width: 40, height: 40, borderRadius: t.radius.full, alignItems: "center", justifyContent: "center", backgroundColor: t.colors.default }}>
        <Icon name="mic" size={20} color="accent" />
      </View>
      <View style={{ flex: 1, gap: t.spacing.xxs }}>
        <Text variant="label">{tr("mediaAtt.voiceNote")}</Text>
        <Text variant="caption" color="muted">
          {status.playing ? tr("mediaAtt.playing") : tr("mediaAtt.tapPlayToListen")} · {fmt(status.currentTime)} / {fmt(status.duration)}
        </Text>
      </View>
      <Button title={status.playing ? tr("mediaAtt.pause") : tr("mediaAtt.play")} size="sm" variant="secondary" onPress={toggle} />
    </Card>
  );
}

/** Photos + voice notes attached to a request or done on a listing. */
export function MediaGallery({ media, imageHeight = 140 }: { media?: RequestMedia[] | null; imageHeight?: number }) {
  const t = useAppTheme();
  const tr = useTranslation();
  if (!media?.length) return null;
  const images = media.filter((m) => !isAudio(m));
  const audios = media.filter(isAudio);

  return (
    <View style={{ gap: t.spacing.sm }}>
      {images.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.sm }}>
          {images.map((m) => (
            <Image
              key={m.id}
              source={{ uri: m.url }}
              style={{ width: imageHeight * 1.25, height: imageHeight, borderRadius: t.radius.lg, backgroundColor: t.colors.default }}
              contentFit="contain"
              accessibilityLabel={tr("mediaAtt.attachedPhotoA11y")}
            />
          ))}
        </ScrollView>
      )}
      {audios.map((m) => (
        <VoiceNotePlayer key={m.id} url={m.url} />
      ))}
    </View>
  );
}
