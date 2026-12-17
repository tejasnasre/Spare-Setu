import { useEffect, useState } from "react";
import { FlatList, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useAppTheme } from "@/theme";
import { Button, Input, Notice, Screen, ScreenHeader, Text } from "@/components/ui";
import { ErrorBox, Loading } from "@/components/shop";
import { keys, useSendMessage, useThreadMessages } from "@/lib/queries";
import { useViewer } from "@/lib/session";
import { ago } from "@/lib/format";
import { useTranslation } from "@/lib/i18n";
import type { ChatMessage } from "@/lib/types";

function Bubble({ m, mine }: { m: ChatMessage; mine: boolean }) {
  const t = useAppTheme();
  const tr = useTranslation();
  return (
    <View style={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "82%", gap: 2 }}>
      <View
        style={{
          backgroundColor: mine ? t.colors.accent : t.colors.surface,
          borderWidth: mine ? 0 : 1,
          borderColor: t.colors.border,
          paddingHorizontal: t.spacing.md,
          paddingVertical: t.spacing.sm,
          borderRadius: t.radius.md,
        }}
      >
        <Text style={{ color: mine ? t.colors.accentForeground : t.colors.foreground }}>{m.body ?? tr("messages.attachment")}</Text>
      </View>
      <Text variant="caption" color="muted" style={{ alignSelf: mine ? "flex-end" : "flex-start" }}>
        {ago(m.createdAt)}
      </Text>
    </View>
  );
}

/** One buyer ↔ supplier conversation. Messages come newest first, so the list is inverted. */
export default function Chat() {
  const t = useAppTheme();
  const tr = useTranslation();
  const qc = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const viewer = useViewer();
  const q = useThreadMessages(id);
  const send = useSendMessage(id);
  const [draft, setDraft] = useState("");

  const messages = q.data?.pages.flatMap((p) => p.items) ?? [];

  // Opening a thread marks it read on the server; refresh the list's unread badges on the way back.
  useEffect(() => {
    return () => {
      void qc.invalidateQueries({ queryKey: keys.threads });
    };
  }, [qc]);

  function submit() {
    const body = draft.trim();
    if (!body || send.isPending) return;
    send.mutate({ body }, { onSuccess: () => setDraft("") });
  }

  return (
    <Screen header={<ScreenHeader title={tr("messages.title")} />} style={{ padding: 0, gap: 0 }}>
      <KeyboardAvoidingView behavior="padding" automaticOffset style={{ flex: 1 }}>
        {q.isPending ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <Loading />
          </View>
        ) : q.error ? (
          <View style={{ padding: t.spacing.lg }}>
            <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
          </View>
        ) : (
          <FlatList
            inverted
            data={messages}
            keyExtractor={(m) => m.id}
            contentContainerStyle={{ padding: t.spacing.lg, gap: t.spacing.sm }}
            renderItem={({ item }) => <Bubble m={item} mine={item.senderOrganizationId === viewer.business?.id} />}
            onEndReached={() => {
              if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage();
            }}
            onEndReachedThreshold={0.3}
            ListFooterComponent={q.isFetchingNextPage ? <Loading /> : undefined}
            keyboardShouldPersistTaps="handled"
          />
        )}

        {send.error ? (
          <View style={{ paddingHorizontal: t.spacing.lg }}>
            <Notice tone="destructive" title={tr("messages.sendFailed")}>
              {send.error.message}
            </Notice>
          </View>
        ) : null}

        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            gap: t.spacing.sm,
            padding: t.spacing.md,
            borderTopWidth: 1,
            borderTopColor: t.colors.border,
          }}
        >
          <View style={{ flex: 1 }}>
            <Input value={draft} onChangeText={setDraft} placeholder={tr("messages.inputPlaceholder")} multiline style={{ maxHeight: 120 }} />
          </View>
          <Button title={tr("messages.send")} onPress={submit} disabled={!draft.trim()} loading={send.isPending} />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
