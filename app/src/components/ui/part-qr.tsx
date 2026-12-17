import { Share, View } from "react-native";
import { QRCode } from "@/shared/components/qr-code";
import { useTranslation } from "@/lib/i18n";
import { useAppTheme } from "@/theme";
import { Text } from "./text";

type PartQrProps = {
  /** Raw part number for inventory labels; the QR resolves to a part search in /scan. */
  partNumber?: string;
  /** Override the encoded payload (e.g. a product deep link). */
  value?: string;
  /** Collapsed pill label; defaults to the inventory "Show part QR" copy. */
  label?: string;
  /** Text shared by the expanded Share action; defaults to the encoded payload. */
  shareMessage?: string;
};

/**
 * Tap-to-expand QR. On inventory items it encodes the raw part number, so the in-app scanner
 * (/scan) resolves it to a part search; on product pages it encodes the product deep link so a
 * scan opens that product. Colors stay light in dark mode on purpose: scanners need dark on
 * light.
 */
export function PartQr({ partNumber, value, label, shareMessage }: PartQrProps) {
  const t = useAppTheme();
  const tr = useTranslation();
  const data = value ?? partNumber ?? "";
  if (!data) return null;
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
          <QRCode.ExpandableLabel onPress={() => void Share.share({ message: shareMessage ?? data })}>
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
