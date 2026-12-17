import { Share, View } from "react-native";
import { QRCode } from "@/shared/components/qr-code";
import { useTranslation } from "@/lib/i18n";
import { useAppTheme } from "@/theme";
import { Text } from "./text";

/**
 * Tap-to-expand QR of a part number. Our scanner (/scan) turns any scanned code into a part
 * search, so a seller can show this at the counter or print it on loose stock and it scans
 * straight back to the part. Colors stay light in dark mode on purpose: scanners need dark on light.
 */
export function PartQr({ partNumber }: { partNumber: string }) {
  const t = useAppTheme();
  const tr = useTranslation();
  return (
    <View style={{ alignItems: "center", paddingVertical: t.spacing.sm }}>
      <QRCode backgroundColorFocused="#FFFFFF">
        <QRCode.Label>
          <Text variant="label" style={{ color: "#000" }}>
            {tr("inventory.showPartQr")}
          </Text>
        </QRCode.Label>
        <QRCode.Value value={partNumber} />
        <QRCode.Actions>
          <QRCode.ExpandableLabel onPress={() => void Share.share({ message: partNumber })}>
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
