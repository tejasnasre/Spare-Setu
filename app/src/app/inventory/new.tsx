import { router } from "expo-router";
import { useAppTheme } from "@/theme";
import { Screen, ScreenHeader } from "@/components/ui";
import { SignInPrompt } from "@/components/shop/catalog";
import { InventoryItemForm } from "@/components/inventory/item-form";
import { useCreateInventory } from "@/lib/queries";
import { useViewer } from "@/lib/session";
import { useTranslation } from "@/lib/i18n";

/** Add one stock item manually. Only title + quantity are required. */
export default function NewInventoryItem() {
  const t = useAppTheme();
  const tr = useTranslation();
  const viewer = useViewer();
  const create = useCreateInventory();

  if (!viewer.ready) {
    return <SignInPrompt icon="box" title={tr("inventory.signInTitle")} body={tr("inventory.signInBodyShort")} />;
  }

  return (
    <Screen scroll header={<ScreenHeader title={tr("inventory.signInTitle")} />} style={{ gap: t.spacing.lg }}>
      <InventoryItemForm
        submitLabel={tr("inventory.addToStock")}
        saving={create.isPending}
        error={create.error?.message}
        onSubmit={async (input) => {
          await create.mutateAsync({ ...input, source: "manual" });
          router.back();
        }}
      />
    </Screen>
  );
}
