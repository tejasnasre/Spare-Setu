import { RefreshControl, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useAppTheme } from "@/theme";
import { Badge, Card, Divider, Icon, Screen, ScreenHeader, Text } from "@/components/ui";
import { ErrorBox, Loading, orderTone } from "@/components/shop";
import { useOrder } from "@/lib/queries";
import { conditionLabels, orderStatusLabels, rupees } from "@/lib/format";

const pickupSteps = ["placed", "confirmed", "ready_for_pickup", "delivered", "completed"];
const deliverySteps = ["placed", "confirmed", "out_for_delivery", "delivered", "completed"];

export default function OrderDetail() {
  const t = useAppTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useOrder(id);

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
  const steps = o.fulfilmentMode === "pickup" ? pickupSteps : deliverySteps;
  const at = steps.indexOf(o.status);
  const gst = o.cgstPaise + o.sgstPaise + o.igstPaise;

  return (
    <Screen
      scroll
      header={<ScreenHeader title="Order" />}
      style={{ gap: t.spacing.lg }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={t.colors.accent} />}
    >
      <View style={{ gap: t.spacing.xs }}>
        <Badge label={orderStatusLabels[o.status] ?? o.status} tone={orderTone(o.status)} />
        <Text variant="title">
          {o.quantity} × {o.partSnapshot.description}
        </Text>
        <Text color="muted">{[o.partSnapshot.partNumber, o.partSnapshot.brand, conditionLabels[o.partSnapshot.condition], o.code].filter(Boolean).join(" · ")}</Text>
      </View>

      {at >= 0 && (
        <Card>
          {steps.map((s, i) => (
            <View key={s} style={{ flexDirection: "row", alignItems: "center", gap: t.spacing.sm }}>
              <Icon name="check" size={18} color={i <= at ? "success" : "border"} />
              <Text color={i <= at ? "foreground" : "muted"} style={i === at ? { fontWeight: "600" } : undefined}>
                {orderStatusLabels[s]}
              </Text>
            </View>
          ))}
        </Card>
      )}

      <Card>
        <Text variant="label" color="muted">
          {o.side === "buyer" ? "Seller" : "Buyer"}
        </Text>
        <Text variant="heading">{counterparty.tradeName ?? counterparty.legalName}</Text>
        <Text color="muted">{counterparty.address}</Text>
        {!!counterparty.phone && <Text color="link">{counterparty.phone}</Text>}
      </Card>

      <Card>
        <Line k="Subtotal" v={rupees(o.subtotalPaise)} />
        {o.deliveryFeePaise > 0 && <Line k="Delivery" v={rupees(o.deliveryFeePaise)} />}
        <Line k={o.igstPaise ? "IGST" : "CGST + SGST"} v={rupees(gst)} />
        <Divider />
        <Line k="Total" v={rupees(o.totalPaise)} bold />
        <Text variant="caption" color="muted">
          Payment: {o.paymentStatus} · {o.fulfilmentMode === "pickup" ? "Pickup" : "Delivery"}
        </Text>
      </Card>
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
