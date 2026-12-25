import { useEffect, useRef, useState } from "react";
import { Linking, Pressable, RefreshControl, Share, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAppTheme } from "@/theme";
import { Badge, Button, Card, Chip, ConfirmDialog, Divider, Icon, Input, Notice, Screen, ScreenHeader, Text } from "@/components/ui";
import { ErrorBox, Loading, orderTone } from "@/components/shop";
import { HiddenParty } from "@/components/shop/hidden-party";
import { useBookRider, useCreateOnlinePayment, useOrder, useRaiseDispute, useSubmitReview, useUpdateDeliveryLocation, useUpdateOrderStatus } from "@/lib/queries";
import { useAppActive } from "@/lib/use-app-active";
import { pickDocumentFromFiles, uploadMedia, type PickedFile } from "@/lib/media";
import { getCurrentLocation, requestLocationPermission } from "@/lib/location";
import { ago, conditionLabel, km, num, orderStatusLabel, roleLabel, rupees, shortDate } from "@/lib/format";
import { useTranslation, type TranslationKey } from "@/lib/i18n";
import { useViewer } from "@/lib/session";
import { roleCan } from "@/lib/permissions";
import type { Delivery, Dispute } from "@/lib/types";

const pickupSteps = ["placed", "confirmed", "ready_for_pickup", "delivered", "completed"];
const deliverySteps = ["placed", "confirmed", "out_for_delivery", "delivered", "completed"];

const disputeReasons = ["wrong_part", "damaged", "not_delivered", "counterfeit", "quantity_mismatch", "price_mismatch", "other"] as const;
type DisputeReason = (typeof disputeReasons)[number];

const disputeTone = (status: Dispute["status"]) => (status === "resolved" ? "success" : status === "rejected" ? "danger" : status === "under_review" ? "warning" : "accent") as "success" | "danger" | "warning" | "accent";
const deliveryTone = (status: Delivery["status"]) => (status === "delivered" ? "success" : status === "cancelled" ? "danger" : status === "booked" ? "warning" : "accent") as "success" | "danger" | "warning" | "accent";
const activeDeliveryStatuses: Delivery["status"][] = ["booked", "picked_up", "in_transit"];

export default function OrderDetail() {
  const t = useAppTheme();
  const tr = useTranslation();
  const viewer = useViewer();
  const role = viewer.business?.role;
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useOrder(id);
  const raise = useRaiseDispute(id);
  const book = useBookRider(id);
  const pay = useCreateOnlinePayment(id);
  const updateLocation = useUpdateDeliveryLocation(id);
  const updateStatus = useUpdateOrderStatus(id);
  const review = useSubmitReview(id);
  const appActive = useAppActive();
  const wasActive = useRef(appActive);
  const [payError, setPayError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [reason, setReason] = useState<DisputeReason>("wrong_part");
  const [description, setDescription] = useState("");
  const [evidence, setEvidence] = useState<PickedFile[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [disputeError, setDisputeError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success"; title: string; body?: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewComment, setReviewComment] = useState("");
  const [riderOpen, setRiderOpen] = useState(false);
  const [riderName, setRiderName] = useState("");
  const [riderPhone, setRiderPhone] = useState("");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [riderError, setRiderError] = useState<string | null>(null);
  const [handoverOpen, setHandoverOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [handoverCode, setHandoverCode] = useState("");
  const [handoverError, setHandoverError] = useState<string | null>(null);
  const [locationBusy, setLocationBusy] = useState<string | null>(null);

  // Returning from the browser checkout: refetch so a verified payment shows up promptly.
  useEffect(() => {
    const becameActive = appActive && !wasActive.current;
    wasActive.current = appActive;
    if (becameActive) void q.refetch();
  }, [appActive, q]);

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

  const { order: o, counterparty, delivery } = q.data;
  const onlinePaymentsEnabled = q.data.onlinePaymentsEnabled ?? false;
  const disputes = q.data.disputes ?? [];
  const hasOpenDispute = disputes.some((d) => d.status === "open" || d.status === "under_review");
  const canDispute = (o.status === "delivered" || o.status === "completed") && !hasOpenDispute && roleCan(role, { order: ["dispute"] });
  const steps = o.fulfilmentMode === "pickup" ? pickupSteps : deliverySteps;
  const at = steps.indexOf(o.status);
  const gst = o.cgstPaise + o.sgstPaise + o.igstPaise;
  const isSeller = o.side === "seller";
  const isBuyer = o.side === "buyer";
  /** Offered without a name and not confirmed yet: the seller decides now, the buyer waits. */
  const unnamed = !!o.sellerHidden;
  /** Role gates mirror the API: hide actions this member can't perform (the API would 403). */
  const canFulfil = roleCan(role, { order: ["fulfil"] });
  const canReceive = roleCan(role, { order: ["receive"] });
  const canPay = roleCan(role, { purchase: ["pay_order"] });
  const canPayOnline = isBuyer && canPay && onlinePaymentsEnabled && !unnamed && o.status !== "cancelled" && o.paymentStatus !== "paid";
  const activeDelivery = !!delivery && activeDeliveryStatuses.includes(delivery.status);
  const showDeliveryCard = !!delivery || (o.fulfilmentMode !== "pickup" && (o.status === "confirmed" || o.status === "out_for_delivery"));
  const canBookRider = isSeller && canFulfil && !delivery && (o.status === "confirmed" || o.status === "out_for_delivery");
  const canChangeRider = isSeller && canFulfil && activeDelivery && (o.status === "confirmed" || o.status === "out_for_delivery");
  const canCancel = roleCan(role, { order: ["cancel"] });
  // Confirming a hidden order gives our name away; like the API, only let someone who could also decline do it.
  const canConfirmOrder = isSeller && canFulfil && o.status === "placed" && (!unnamed || canCancel);
  const canMarkReady = isSeller && canFulfil && o.status === "confirmed" && o.fulfilmentMode === "pickup";
  const canMarkDelivered = isSeller && canFulfil && (o.status === "ready_for_pickup" || o.status === "out_for_delivery");
  const canConfirmReceived = isBuyer && canReceive && o.status === "delivered";
  const canReview = !!q.data.canReview && roleCan(role, { review: ["create"] });
  const hasOrderActions = canConfirmOrder || canMarkReady || canMarkDelivered || canConfirmReceived;

  function openRiderDialog(existing?: Delivery | null) {
    book.reset();
    setRiderError(null);
    setRiderName(existing?.riderName ?? "");
    setRiderPhone(existing?.riderPhone ?? "");
    setVehicleNumber(existing?.vehicleNumber ?? "");
    setRiderOpen(true);
  }

  async function submitRider() {
    setRiderError(null);
    const name = riderName.trim();
    try {
      await book.mutateAsync({
        riderName: name,
        riderPhone: riderPhone.trim(),
        vehicleNumber: vehicleNumber.trim() || undefined,
      });
      setRiderOpen(false);
      setNotice({ tone: "success", title: tr("delivery.riderBookedTitle"), body: tr("delivery.riderBookedBody", { name }) });
    } catch (e) {
      setRiderError(e instanceof Error ? e.message : tr("delivery.couldntBook"));
    }
  }

  async function startOnlinePayment() {
    setPayError(null);
    try {
      const attempt = await pay.mutateAsync();
      await Linking.openURL(attempt.checkoutUrl);
    } catch (e) {
      setPayError(e instanceof Error ? e.message : tr("orderDetail.couldntStartPayment"));
    }
  }

  async function changeStatus(status: "confirmed" | "ready_for_pickup" | "completed") {
    setActionError(null);
    try {
      await updateStatus.mutateAsync({ status });
      setNotice({ tone: "success", title: tr("orderDetail.orderUpdated") });
    } catch (e) {
      setActionError(e instanceof Error ? e.message : tr("orderDetail.couldntUpdateOrder"));
    }
  }

  /** Seller declines (and stays hidden) or buyer stops waiting. Either way the buyer's other offers reopen. */
  async function cancelUnnamed() {
    setCancelOpen(false);
    setActionError(null);
    try {
      await updateStatus.mutateAsync({ status: "cancelled", note: tr(isSeller ? "privacy.declineNote" : "privacy.cancelNote") });
      if (isBuyer && o.requestId) router.replace(`/requests/${o.requestId}`);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : tr("orderDetail.couldntUpdateOrder"));
    }
  }

  async function submitDelivered() {
    setHandoverError(null);
    try {
      await updateStatus.mutateAsync({ status: "delivered", handoverCode: handoverCode.trim() });
      setHandoverOpen(false);
      setHandoverCode("");
      setNotice({ tone: "success", title: tr("orderDetail.orderUpdated") });
    } catch (e) {
      setHandoverError(e instanceof Error ? e.message : tr("orderDetail.couldntUpdateOrder"));
    }
  }

  async function sendLiveLocation() {
    setActionError(null);
    setLocationBusy("location");
    try {
      if (!(await requestLocationPermission())) {
        setActionError(tr("delivery.locationDenied"));
        return;
      }
      const pos = await getCurrentLocation();
      await updateLocation.mutateAsync({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      setNotice({ tone: "success", title: tr("delivery.liveTracking"), body: tr("delivery.autoRefresh") });
    } catch (e) {
      setActionError(e instanceof Error ? e.message : tr("delivery.couldntShareLocation"));
    } finally {
      setLocationBusy(null);
    }
  }

  async function markDeliveryStatus(status: "picked_up" | "in_transit") {
    setActionError(null);
    setLocationBusy(status);
    try {
      await updateLocation.mutateAsync({ status });
      setNotice({ tone: "success", title: tr("orderDetail.orderUpdated") });
    } catch (e) {
      setActionError(e instanceof Error ? e.message : tr("orderDetail.couldntUpdateOrder"));
    } finally {
      setLocationBusy(null);
    }
  }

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

      {notice ? (
        <Notice tone={notice.tone} title={notice.title}>
          {notice.body}
        </Notice>
      ) : null}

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

      {showDeliveryCard ? (
        <Card style={{ gap: t.spacing.sm }}>
          <Text variant="label" color="muted">
            {tr("delivery.title")}
          </Text>
          {delivery ? (
            <>
              <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: t.spacing.sm }}>
                <Text variant="heading">{delivery.riderName}</Text>
                <Badge label={tr(`delivery.status_${delivery.status}` as TranslationKey)} tone={deliveryTone(delivery.status)} />
              </View>
              {delivery.vehicleNumber ? (
                <Text variant="caption" color="muted">
                  {tr("delivery.vehicleLine", { number: delivery.vehicleNumber })}
                </Text>
              ) : null}
              <Text color="link">{delivery.riderPhone}</Text>
              {!!delivery.dropLabel && (
                <Text variant="caption" color="muted">
                  {tr("delivery.dropAt", { address: delivery.dropLabel })}
                </Text>
              )}
              <Button
                title={tr("delivery.callRider")}
                variant="secondary"
                size="sm"
                onPress={() => void Linking.openURL(`tel:${delivery.riderPhone}`)}
              />
              {activeDelivery ? (
                <>
                  <Divider />
                  <Text variant="label" color="muted">
                    {tr("delivery.liveLocation")}
                  </Text>
                  {delivery.currentLat != null && delivery.currentLng != null ? (
                    <>
                      <Text variant="caption" color="muted">
                        {tr("delivery.locationUpdated", { ago: ago(delivery.lastLocationAt ?? delivery.updatedAt) })}
                      </Text>
                      {delivery.locationNote ? (
                        <Text variant="caption" color="muted">
                          {delivery.locationNote}
                        </Text>
                      ) : null}
                      {delivery.distanceRemainingKm != null ? (
                        <Text variant="label" color="accent">
                          {tr("delivery.distanceToDrop", { distance: km(delivery.distanceRemainingKm) })}
                        </Text>
                      ) : null}
                      <Button
                        title={tr("delivery.openInMaps")}
                        variant="secondary"
                        size="sm"
                        onPress={() =>
                          void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${delivery.currentLat},${delivery.currentLng}`)
                        }
                      />
                    </>
                  ) : (
                    <Text variant="caption" color="muted">
                      {tr("delivery.notSharedYet")}
                    </Text>
                  )}
                  {isSeller && canFulfil ? (
                    <Button
                      title={tr("delivery.shareLocation")}
                      variant="secondary"
                      size="sm"
                      loading={locationBusy === "location"}
                      disabled={!!locationBusy}
                      onPress={() => void sendLiveLocation()}
                    />
                  ) : null}
                  {isSeller && canFulfil && delivery.status === "booked" ? (
                    <Button
                      title={tr("delivery.markPickedUp")}
                      variant="secondary"
                      size="sm"
                      loading={locationBusy === "picked_up"}
                      disabled={!!locationBusy}
                      onPress={() => void markDeliveryStatus("picked_up")}
                    />
                  ) : null}
                  {isSeller && canFulfil && delivery.status !== "in_transit" ? (
                    <Button
                      title={tr("delivery.markInTransit")}
                      variant="secondary"
                      size="sm"
                      loading={locationBusy === "in_transit"}
                      disabled={!!locationBusy}
                      onPress={() => void markDeliveryStatus("in_transit")}
                    />
                  ) : null}
                </>
              ) : null}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.spacing.sm }}>
                <Button
                  title={tr("delivery.shareTrackingLink")}
                  variant="ghost"
                  size="sm"
                  onPress={() => void Share.share({ message: tr("delivery.shareMessage", { code: o.code, url: delivery.trackingUrl }) })}
                />
                <Button
                  title={tr("delivery.openTrackingPage")}
                  variant="ghost"
                  size="sm"
                  onPress={() => void Linking.openURL(delivery.trackingUrl)}
                />
              </View>
              {canChangeRider ? (
                <Button title={tr("delivery.changeRider")} variant="secondary" size="sm" onPress={() => openRiderDialog(delivery)} />
              ) : null}
            </>
          ) : (
            <>
              <Text color="muted" variant="caption">
                {isSeller ? tr("delivery.noRiderYet") : tr("delivery.notBookedYet")}
              </Text>
              {canBookRider ? <Button title={tr("delivery.bookRider")} onPress={() => openRiderDialog(null)} /> : null}
            </>
          )}
        </Card>
      ) : null}

      {unnamed && isSeller && o.status === "placed" ? (
        <Notice title={tr("privacy.lookTitle", { buyer: counterparty.tradeName ?? counterparty.legalName })}>{tr("privacy.lookBody")}</Notice>
      ) : null}
      {unnamed && isBuyer && o.status === "placed" ? (
        <Card style={{ gap: t.spacing.md }}>
          <HiddenParty side="seller" verified />
          <Text variant="heading">{tr("privacy.waitTitle")}</Text>
          <Text color="muted">{tr("privacy.waitBody")}</Text>
          {canCancel ? <Button title={tr("privacy.cancelWait")} variant="secondary" size="sm" loading={updateStatus.isPending} onPress={() => setCancelOpen(true)} /> : null}
        </Card>
      ) : null}
      {unnamed && isBuyer && o.status === "cancelled" ? <Notice tone="warning" title={tr("privacy.declined")} /> : null}

      {hasOrderActions ? (
        <View style={{ gap: t.spacing.sm }}>
          {canConfirmOrder ? (
            <Button
              title={tr(unnamed ? "privacy.confirmShare" : "orderDetail.confirmOrder")}
              loading={updateStatus.isPending}
              onPress={() => void changeStatus("confirmed")}
            />
          ) : null}
          {canConfirmOrder && unnamed ? (
            <Button title={tr("privacy.decline")} variant="secondary" disabled={updateStatus.isPending} onPress={() => setCancelOpen(true)} />
          ) : null}
          {canMarkReady ? (
            <Button
              title={tr("orderDetail.markReadyForPickup")}
              loading={updateStatus.isPending}
              onPress={() => void changeStatus("ready_for_pickup")}
            />
          ) : null}
          {canMarkDelivered ? (
            <Button
              title={tr("orderDetail.markDelivered")}
              loading={updateStatus.isPending}
              onPress={() => {
                updateStatus.reset();
                setHandoverError(null);
                setHandoverCode("");
                setHandoverOpen(true);
              }}
            />
          ) : null}
          {canConfirmReceived ? (
            <Button
              title={tr("orderDetail.confirmReceived")}
              loading={updateStatus.isPending}
              onPress={() => void changeStatus("completed")}
            />
          ) : null}
        </View>
      ) : null}

      {actionError ? (
        <Notice tone="destructive" title={tr("orderDetail.couldntUpdateOrder")}>
          {actionError}
        </Notice>
      ) : null}

      <Card>
        <Text variant="label" color="muted">
          {o.side === "buyer" ? tr("orderDetail.seller") : tr("orderDetail.buyer")}
        </Text>
        {unnamed && isBuyer ? <HiddenParty side="seller" verified /> : <Text variant="heading">{counterparty.tradeName ?? counterparty.legalName}</Text>}
        {!!counterparty.address && <Text color="muted">{counterparty.address}</Text>}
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
        {canPayOnline ? (
          <View style={{ gap: t.spacing.xs }}>
            <Button
              title={tr("orderDetail.payOnline", { amount: rupees(o.totalPaise) })}
              loading={pay.isPending}
              onPress={() => void startOnlinePayment()}
            />
            <Text variant="caption" color="muted">
              {tr("orderDetail.payOnlineHint")}
            </Text>
            {payError ? (
              <Notice tone="destructive" title={tr("orderDetail.couldntStartPayment")}>
                {payError}
              </Notice>
            ) : null}
          </View>
        ) : null}
      </Card>

      {canReview ? (
        <Card>
          <Text variant="heading">{tr("orderDetail.rateTitle")}</Text>
          <Text variant="caption" color="muted">
            {tr("orderDetail.rateHint", { name: counterparty.tradeName ?? counterparty.legalName })}
          </Text>
          <View style={{ flexDirection: "row", gap: t.spacing.sm }} accessibilityRole="adjustable" accessibilityLabel={tr("orderDetail.ratingA11y", { rating: num(reviewRating) })}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable key={n} accessibilityLabel={tr("orderDetail.rateStarsA11y", { count: num(n) })} onPress={() => setReviewRating(n)} hitSlop={6}>
                <Icon name="star" size={32} color={n <= reviewRating ? "accent" : "muted"} />
              </Pressable>
            ))}
          </View>
          <Input
            label={tr("orderDetail.reviewCommentLabel")}
            value={reviewComment}
            onChangeText={setReviewComment}
            placeholder={tr("orderDetail.reviewCommentPlaceholder")}
            multiline
          />
          {review.error ? (
            <Notice tone="destructive" title={tr("orderDetail.couldntReview")}>
              {review.error.message}
            </Notice>
          ) : null}
          {review.isSuccess ? (
            <Notice tone="success" title={tr("orderDetail.reviewThanks")} />
          ) : (
            <Button
              title={tr("orderDetail.submitReview")}
              loading={review.isPending}
              disabled={reviewRating < 1}
              onPress={() => review.mutate({ rating: reviewRating, comment: reviewComment.trim() || undefined })}
            />
          )}
        </Card>
      ) : null}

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
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title={tr(isSeller ? "privacy.declineTitle" : "privacy.cancelTitle")}
        description={tr(isSeller ? "privacy.declineBody" : "privacy.cancelBody")}
        confirmLabel={tr(isSeller ? "privacy.decline" : "privacy.cancelWait")}
        tone="danger"
        onConfirm={() => void cancelUnnamed()}
      />

      <ConfirmDialog
        open={riderOpen}
        onOpenChange={(open) => {
          if (!book.isPending) setRiderOpen(open);
        }}
        title={tr("delivery.bookDialogTitle")}
        description={tr("delivery.bookDialogDescription")}
        confirmLabel={tr("delivery.confirmBook")}
        loading={book.isPending}
        onConfirm={() => void submitRider()}
      >
        <View style={{ gap: t.spacing.sm }}>
          <Input
            label={tr("delivery.riderName")}
            value={riderName}
            onChangeText={setRiderName}
            placeholder={tr("delivery.riderNamePlaceholder")}
            autoCapitalize="words"
          />
          <Input
            label={tr("delivery.riderPhone")}
            value={riderPhone}
            onChangeText={setRiderPhone}
            placeholder={tr("delivery.riderPhonePlaceholder")}
            keyboardType="phone-pad"
          />
          <Input
            label={tr("delivery.vehicleNumber")}
            value={vehicleNumber}
            onChangeText={setVehicleNumber}
            placeholder={tr("delivery.vehicleNumberPlaceholder")}
            autoCapitalize="characters"
          />
          {riderError ? (
            <Notice tone="destructive" title={tr("delivery.couldntBook")}>
              {riderError}
            </Notice>
          ) : null}
        </View>
      </ConfirmDialog>

      <ConfirmDialog
        open={handoverOpen}
        onOpenChange={(open) => {
          if (!updateStatus.isPending) setHandoverOpen(open);
        }}
        title={tr("orderDetail.markDelivered")}
        description={tr("orderDetail.handoverHint")}
        confirmLabel={tr("orderDetail.markDelivered")}
        loading={updateStatus.isPending}
        onConfirm={() => void submitDelivered()}
      >
        <View style={{ gap: t.spacing.sm }}>
          <Input
            label={tr("orderDetail.handoverCode")}
            value={handoverCode}
            onChangeText={setHandoverCode}
            placeholder={tr("orderDetail.handoverPlaceholder")}
            keyboardType="number-pad"
            maxLength={6}
          />
          {handoverError ? (
            <Notice tone="destructive" title={tr("orderDetail.couldntUpdateOrder")}>
              {handoverError}
            </Notice>
          ) : null}
        </View>
      </ConfirmDialog>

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
