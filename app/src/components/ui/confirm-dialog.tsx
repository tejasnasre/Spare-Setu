import type { ReactNode } from "react";
import { View } from "react-native";
import { Dialog } from "@/shared/components/dialog";
import { useAppTheme } from "@/theme";
import { Button } from "./button";
import { useTranslation } from "@/lib/i18n";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children?: ReactNode;
  /** Omit for an info-only dialog with a single "OK" / cancelLabel button. */
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm?: () => void;
  loading?: boolean;
  tone?: "primary" | "danger";
};

/** Themed Reacticx Dialog with our Buttons. One decision per dialog, two buttons max. */
export function ConfirmDialog({ open, onOpenChange, title, description, children, confirmLabel, cancelLabel, onConfirm, loading, tone = "primary" }: Props) {
  const t = useAppTheme();
  const tr = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay dismissOnPress={!loading} />
        <Dialog.Content from="bottom" style={{ gap: t.spacing.lg }}>
          <Dialog.Header>
            <Dialog.Title>{title}</Dialog.Title>
            {description ? <Dialog.Description>{description}</Dialog.Description> : null}
          </Dialog.Header>
          {children}
          <View style={{ flexDirection: "row", gap: t.spacing.sm }}>
            <Button
              title={cancelLabel ?? (confirmLabel ? tr("common.cancel") : tr("common.ok"))}
              variant={confirmLabel ? "secondary" : "primary"}
              disabled={loading}
              onPress={() => onOpenChange(false)}
              style={{ flex: 1 }}
            />
            {confirmLabel ? <Button title={confirmLabel} variant={tone} loading={loading} onPress={onConfirm} style={{ flex: 1 }} /> : null}
          </View>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog>
  );
}
