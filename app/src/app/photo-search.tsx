import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useMutation } from "@tanstack/react-query";
import { Button, Card, Icon, Notice, Screen, ScreenHeader, Text } from "@/components/ui";
import { EmptyState } from "@/components/shop";
import { ProductCard } from "@/components/shop/catalog";
import { ApiError } from "@/lib/api";
import { pickSearchPhoto, searchByPhoto, type SearchPhoto } from "@/lib/photo-search";
import { useBrowseStore } from "@/stores";
import { useAppTheme } from "@/theme";
import { num } from "@/lib/format";
import { useTranslation } from "@/lib/i18n";

/**
 * Photo → similar listings. For the buyer holding a broken part with no readable label:
 * snap it and see listings that look like it (matched on sellers' photos and descriptions).
 * Runs on the server (docs/search.md); when photo search is down we send them to text search.
 */
export default function PhotoSearchScreen() {
  const t = useAppTheme();
  const tr = useTranslation();
  const place = useBrowseStore((s) => s.place);
  const [photo, setPhoto] = useState<SearchPhoto | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const [picking, setPicking] = useState<"camera" | "library" | null>(null);

  const search = useMutation({ mutationFn: (p: SearchPhoto) => searchByPhoto(p, place) });
  const unavailable = search.error instanceof ApiError && search.error.code === "PHOTO_SEARCH_UNAVAILABLE";
  const items = search.data?.items ?? [];

  const pick = async (source: "camera" | "library") => {
    if (picking || search.isPending) return;
    setPicking(source);
    setPickError(null);
    try {
      const p = await pickSearchPhoto(source);
      if (!p) return;
      setPhoto(p);
      search.mutate(p);
    } catch (cause) {
      setPickError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPicking(null);
    }
  };

  const rows: (typeof items)[] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));

  return (
    <Screen scroll header={<ScreenHeader title={tr("photoSearch.title")} />} style={{ gap: t.spacing.lg }}>
      {photo ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.md }}>
          <Image
            source={{ uri: photo.uri }}
            style={{ width: 72, height: 72, borderRadius: t.radius.md, backgroundColor: t.colors.default }}
            contentFit="cover"
            accessibilityLabel={tr("photoSearch.yourPhotoA11y")}
          />
          <Text color="muted" style={{ flex: 1 }}>
            {search.isPending
              ? tr("photoSearch.searching")
              : search.isSuccess
                ? tr(items.length === 1 ? "photoSearch.found_one" : "photoSearch.found_other", { count: num(items.length) })
                : ""}
          </Text>
        </View>
      ) : (
        <Card style={{ alignItems: "center", gap: t.spacing.sm, paddingVertical: t.spacing["2xl"] }}>
          <Icon name="camera" size={36} color="muted" />
          <Text variant="heading">{tr("photoSearch.heading")}</Text>
          <Text color="muted" style={{ textAlign: "center" }}>
            {tr("photoSearch.body")}
          </Text>
        </Card>
      )}

      <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
        <Button
          title={photo ? tr("photoSearch.retake") : tr("photoSearch.takePhoto")}
          onPress={() => void pick("camera")}
          loading={picking === "camera"}
          disabled={!!picking || search.isPending}
          style={{ flex: 1 }}
        />
        <Button
          title={tr("photoSearch.choosePhoto")}
          variant="secondary"
          onPress={() => void pick("library")}
          loading={picking === "library"}
          disabled={!!picking || search.isPending}
          style={{ flex: 1 }}
        />
      </View>

      {pickError ? (
        <Notice tone="destructive" title={tr("photoSearch.photoError")}>
          {pickError}
        </Notice>
      ) : null}

      {search.isPending ? (
        <Card style={{ alignItems: "center", gap: t.spacing.md, paddingVertical: t.spacing["2xl"] }}>
          <ActivityIndicator color={t.colors.accent} size="large" />
          <Text variant="label">{tr("photoSearch.searching")}</Text>
          <Text variant="caption" color="muted" style={{ textAlign: "center" }}>
            {tr("photoSearch.matchingBody")}
          </Text>
        </Card>
      ) : unavailable ? (
        <View style={{ gap: t.spacing.sm }}>
          <Notice tone="warning" title={tr("photoSearch.unavailableTitle")}>
            {tr("photoSearch.unavailableBody")}
          </Notice>
          <Button title={tr("photoSearch.searchByText")} variant="secondary" onPress={() => router.replace("/search")} />
        </View>
      ) : search.isError ? (
        <View style={{ gap: t.spacing.sm }}>
          <Notice tone="destructive" title={tr("common.somethingWentWrong")}>
            {search.error.message}
          </Notice>
          {photo ? <Button title={tr("common.tryAgain")} variant="secondary" onPress={() => search.mutate(photo)} /> : null}
        </View>
      ) : search.isSuccess && items.length === 0 ? (
        <EmptyState
          icon="box"
          title={tr("photoSearch.noneTitle")}
          body={tr("photoSearch.noneBody")}
          action={tr("home.postRequest")}
          onAction={() => router.push("/request")}
        />
      ) : (
        rows.map((row) => (
          <View key={row[0]!.id} style={{ flexDirection: "row", gap: t.spacing.md }}>
            {row.map((l) => (
              <ProductCard key={l.id} listing={l} />
            ))}
            {row.length === 1 && <View style={{ flex: 1 }} />}
          </View>
        ))
      )}
    </Screen>
  );
}
