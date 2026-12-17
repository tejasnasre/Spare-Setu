import { useState } from "react";
import { Modal, Pressable, Share, View } from "react-native";
import QRCodeStyled from "react-native-qrcode-styled";
import { QRCode } from "@/shared/components/qr-code";
import { useTranslation } from "@/lib/i18n";
import { useAppTheme } from "@/theme";
import { Button } from "./button";
import { Icon } from "./icon";
import { Text } from "./text";

type PartQrProps = {
  /** Raw part number for inventory labels; the QR resolves to a part search in /scan. */
  partNumber?: string;
  /** Override the encoded payload (e.g. a product deep link). */
  value?: string;
  /** Trigger accessibility label and modal title; defaults to the inventory "Show part QR" copy. */
  label?: string;
  /** Text shared by the Share action; defaults to the encoded payload. */
  shareMessage?: string;
  /** Small icon-only trigger that opens the QR in a centered modal; for secondary spots like the product tags row. */
  compact?: boolean;
};

/**
 * Tap-to-expand QR. On inventory items it encodes the raw part number, so the in-app scanner
 * (/scan) resolves it to a part search; on product pages it encodes the product deep link so a
 * scan opens that product. Colors stay light in dark mode on purpose: scanners need dark on
 * light.
 */
export function PartQr({ partNumber, value, label, shareMessage, compact }: PartQrProps) {
  const t = useAppTheme();
  const tr = useTranslation();
  const [open, setOpen] = useState(false);
  const data = value ?? partNumber ?? "";
  if (!data) return null;
  const share = () => void Share.share({ message: shareMessage ?? data });

  if (compact) {
    return (
      <>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label ?? tr("inventory.showPartQr")}
          hitSlop={8}
          onPress={() => setOpen(true)}
          style={({ pressed }) => ({
            alignSelf: "flex-start",
            paddingHorizontal: t.spacing.sm,
            paddingVertical: t.spacing.xxs,
            borderRadius: t.radius.full,
            backgroundColor: t.colors.default,
            borderWidth: 1,
            borderColor: t.colors.border,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Icon name="qr" size={14} color="muted" />
        </Pressable>
        <Modal visible={open} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setOpen(false)}>
          <Pressable
            accessibilityLabel={tr("common.close")}
            onPress={() => setOpen(false)}
            style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center", padding: t.spacing.lg }}
          >
            <Pressable
              onPress={(e) => e.stopPropagation()}
              style={{
                width: "100%",
                maxWidth: 340,
                alignItems: "center",
                gap: t.spacing.md,
                padding: t.spacing.lg,
                borderRadius: t.radius.lg,
                borderWidth: 1,
                borderColor: t.colors.border,
                backgroundColor: t.colors.surface,
              }}
            >
              <View style={{ alignSelf: "stretch", flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text variant="label" style={{ fontWeight: "600" }}>
                  {label ?? tr("inventory.showPartQr")}
                </Text>
                <Pressable accessibilityLabel={tr("common.close")} hitSlop={8} onPress={() => setOpen(false)}>
                  <Icon name="close" size={18} color="muted" />
                </Pressable>
              </View>
              <View style={{ backgroundColor: "#FFFFFF", borderRadius: t.radius.md, padding: t.spacing.sm }}>
                <QRCodeStyled data={data} size={220} padding={8} color="#000000" />
              </View>
              <Button title={tr("inventory.sharePartNumber")} variant="secondary" size="sm" onPress={share} style={{ alignSelf: "stretch" }} />
            </Pressable>
          </Pressable>
        </Modal>
      </>
    );
  }

  return (
    <View style={{ alignItems: "center", paddingVertical: t.spacing.sm }}>
      <QRCode backgroundColorFocused="#FFFFFF">
        <QRCode.Label>
          <Text variant="label" style={{ color: "#000" }}>
            {label ?? tr("inventory.showPartQr")}
          </Text>
        </QRCode.Label>
        <QRCode.Value value={data} />
        <QRCode.Actions>
          <QRCode.ExpandableLabel onPress={share}>
            <QRCode.ExpandableLabel.Icon name="share" />
            <Text variant="label" style={{ color: "#000" }}>
              {tr("inventory.sharePartNumber")}
            </Text>
          </QRCode.ExpandableLabel>
          <QRCode.CloseButton />
        </QRCode.Actions>
      </QRCode>
    </View>
  );
}
