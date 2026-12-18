import { useState } from "react";
import { RefreshControl, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useAppTheme } from "@/theme";
import { Badge, Button, Card, Chip, ConfirmDialog, Divider, Icon, Input, Notice, Screen, ScreenHeader, Text } from "@/components/ui";
import { ErrorBox, Loading, orderTone } from "@/components/shop";
import { useOrder, useRaiseDispute } from "@/lib/queries";
import { pickDocumentFromFiles, uploadMedia, type PickedFile } from "@/lib/media";
import { ago, conditionLabel, num, orderStatusLabel, roleLabel, rupees, shortDate } from "@/lib/format";
import { useTranslation, type TranslationKey } from "@/lib/i18n";
import type { Dispute } from "@/lib/types";

const pickupSteps = ["placed", "confirmed", "ready_for_pickup", "delivered", "completed"];
const deliverySteps = ["placed", "confirmed", "out_for_delivery", "delivered", "completed"];

const disputeReasons = ["wrong_part", "damaged", "not_delivered", "counterfeit", "quantity_mismatch", "price_mismatch", "other"] as const;
type DisputeReason = (typeof disputeReasons)[number];

const disputeTone = (status: Dispute["status"]) => (status === "resolved" ? "success" : status === "rejected" ? "danger" : status === "under_review" ? "warning" : "accent") as "success" | "danger" | "warning" | "accent";

export default function OrderDetail() {
  const t = useAppTheme();
  const tr = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useOrder(id);
  const raise = useRaiseDispute(id);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [reason, setReason] = useState<DisputeReason>("wrong_part");
  const [description, setDescription] = useState("");
  const [evidence, setEvidence] = useState<PickedFile[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [disputeError, setDisputeError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success"; title: string } | null>(null);

  if (q.isPending)
    return (
      <Screen style={{ alignItems: "center", justifyContent: "center" }}>
        <Loading />
      </Screen>
    );
  if (q.error)
    return (
      <Screen>
        <ErrorBox error={q.error} onRetry={() => q.refetch()} />
      </Screen>
    );

  const { order: o, counterparty } = q.data;
  const disputes = q.data.disputes ?? [];
  const hasOpenDispute = disputes.some((d) => d.status === "open" || d.status === "under_review");
  const canDispute = (o.status === "delivered" || o.status === "completed") && !hasOpenDispute;
  const steps = o.fulfilmentMode === "pickup" ? pickupSteps : deliverySteps;
  const at = steps.indexOf(o.status);
  const gst = o.cgstPaise + o.sgstPaise + o.igstPaise;

  async function addEvidence() {
    setDisputeError(null);
    try {
      const picked = await pickDocumentFromFiles();
      if (picked) setEvidence((prev) => [...prev, picked]);
    } catch (e) {
      setDisputeError(e instanceof Error ? e.message : tr("common.somethingWentWrong"));
    }
  }

  async function submitDispute() {
    if (!description.trim()) return;
    setSubmitting(true);
    setDisputeError(null);
    try {
      const mediaIds: string[] = [];
      for (const f of evidence) mediaIds.push((await uploadMedia(f, "dispute_evidence")).id);
      await raise.mutateAsync({ reason, description: description.trim(), evidenceMediaIds: mediaIds.length ? mediaIds : undefined });
      setDialogOpen(false);
      setReason("wrong_part");
      setDescription("");
      setEvidence([]);
      setNotice({ tone: "success", title: tr("dispute.submitted") });
    } catch (e) {
      setDisputeError(e instanceof Error ? e.message : tr("common.somethingWentWrong"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen
      scroll
      header={<ScreenHeader title={tr("orderDetail.title")} />}
      style={{ gap: t.spacing.lg }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={t.colors.accent} />}
    >
      <View style={{ gap: t.spacing.xs }}>
        <Badge label={orderStatusLabel(o.status)} tone={orderTone(o.status)} />
        <Text variant="title">
          {num(o.quantity)} × {o.partSnapshot.description}
        </Text>
        <Text color="muted">{[o.partSnapshot.partNumber, o.partSnapshot.brand, conditionLabel(o.partSnapshot.condition), o.code].filter(Boolean).join(" · ")}</Text>
      </View>

      {notice ? <Notice tone={notice.tone} title={notice.title} /> : null}

      {o.substituteApproval ? (
        <Card>
          <Text variant="label" color="muted">
            {tr("substitutes.approvalRecord")}
          </Text>
          <Text>
            {tr("substitutes.approvedBy", {
              name: o.substituteApproval.approvedByName,
              role: roleLabel(o.substituteApproval.approverRole),
              ago: ago(o.substituteApproval.approvedAt),
            })}
          </Text>
          {o.substituteApproval.note ? (
            <Text variant="caption" color="muted">
              {o.substituteApproval.note}
            </Text>
          ) : null}
        </Card>
      ) : null}

      {at >= 0 && (
        <Card>
          {steps.map((s, i) => (
            <View key={s} style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
              <Icon name="check" size={18} color={i <= at ? "success" : "border"} />
              <Text color={i <= at ? "foreground" : "muted"} style={i === at ? { fontWeight: "600" } : undefined}>
                {orderStatusLabel(s)}
              </Text>
            </View>
          ))}
        </Card>
      )}

      <Card>
        <Text variant="label" color="muted">
          {o.side === "buyer" ? tr("orderDetail.seller") : tr("orderDetail.buyer")}
        </Text>
        <Text variant="heading">{counterparty.tradeName ?? counterparty.legalName}</Text>
        <Text color="muted">{counterparty.address}</Text>
        {!!counterparty.phone && <Text color="link">{counterparty.phone}</Text>}
      </Card>

      <Card>
        <Line k={tr("orderDetail.subtotal")} v={rupees(o.subtotalPaise)} />
        {o.deliveryFeePaise > 0 && <Line k={tr("orderDetail.delivery")} v={rupees(o.deliveryFeePaise)} />}
        <Line k={o.igstPaise ? tr("orderDetail.igst") : tr("orderDetail.cgstSgst")} v={rupees(gst)} />
        <Divider />
        <Line k={tr("orderDetail.total")} v={rupees(o.totalPaise)} bold />
        <Text variant="caption" color="muted">
          {tr("orderDetail.paymentLine", { status: o.paymentStatus, mode: o.fulfilmentMode === "pickup" ? tr("orderDetail.pickup") : tr("orderDetail.deliveryMode") })}
        </Text>
      </Card>

      {disputes.length > 0 && (
        <View style={{ gap: t.spacing.sm }}>
          <Text variant="heading">{tr("dispute.title")}</Text>
          {disputes.map((d) => (
            <Card key={d.id} style={{ gap: t.spacing.xs }}>
              <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: t.spacing.sm }}>
                <Badge label={tr(`dispute.reason_${d.reason}` as TranslationKey)} />
                <Badge label={tr(`dispute.status_${d.status}` as TranslationKey)} tone={disputeTone(d.status)} />
                <Text variant="caption" color="muted" style={{ marginLeft: "auto" }}>
                  {shortDate(d.createdAt)}
                </Text>
              </View>
              <Text>{d.description}</Text>
              {d.resolution ? (
                <Text variant="caption" color="muted">
                  {tr("dispute.resolution")}: {d.resolution}
                </Text>
              ) : null}
            </Card>
          ))}
        </View>
      )}

      {canDispute && (
        <Button
          title={tr("dispute.raise")}
          variant="secondary"
          onPress={() => {
            raise.reset();
            setDisputeError(null);
            setDialogOpen(true);
          }}
        />
      )}

      <ConfirmDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={tr("dispute.dialogTitle")}
        description={tr("dispute.dialogDescription")}
        confirmLabel={tr("dispute.submit")}
        tone="danger"
        loading={submitting}
        onConfirm={() => void submitDispute()}
      >
        <View style={{ gap: t.spacing.sm }}>
          <Text variant="label">{tr("dispute.reasonLabel")}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
            {disputeReasons.map((r) => (
              <Chip key={r} label={tr(`dispute.reason_${r}` as TranslationKey)} selected={reason === r} onPress={() => setReason(r)} />
            ))}
          </View>
          <Input
            label={tr("dispute.descriptionLabel")}
            value={description}
            onChangeText={setDescription}
            multiline
            placeholder={tr("dispute.descriptionPlaceholder")}
            style={{ minHeight: 88, textAlignVertical: "top" }}
          />
          <Button title={tr("dispute.addEvidence")} variant="secondary" size="sm" onPress={() => void addEvidence()} />
          {evidence.map((f, i) => (
            <View key={`${f.uri}-${i}`} style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
              <Icon name="info" size={14} color="muted" />
              <Text variant="caption" color="muted" numberOfLines={1} style={{ flex: 1 }}>
                {f.name}
              </Text>
              <Button title={tr("common.remove")} variant="ghost" size="sm" onPress={() => setEvidence((prev) => prev.filter((_, j) => j !== i))} />
            </View>
          ))}
          <Text variant="caption" color="muted">
            {tr("dispute.evidenceNote")}
          </Text>
          {disputeError ? (
            <Notice tone="destructive" title={tr("dispute.couldntRaise")}>
              {disputeError}
            </Notice>
          ) : null}
        </View>
      </ConfirmDialog>
    </Screen>
  );
}

function Line({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
      <Text color={bold ? "foreground" : "muted"} style={bold ? { fontWeight: "600" } : undefined}>
        {k}
      </Text>
      <Text style={bold ? { fontWeight: "600" } : undefined}>{v}</Text>
    </View>
  );
}
