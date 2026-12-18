import { router, useLocalSearchParams } from "expo-router";
import { useAppTheme } from "@/theme";
import { Screen, ScreenHeader } from "@/components/ui";
import { SignInPrompt } from "@/components/shop/catalog";
import { InventoryItemForm, type InventoryDraft } from "@/components/inventory/item-form";
import { useCreateInventory } from "@/lib/queries";
import { useViewer } from "@/lib/session";
import { useTranslation } from "@/lib/i18n";

/** Add one stock item manually. Only title + quantity are required. */
export default function NewInventoryItem() {
  const t = useAppTheme();
  const tr = useTranslation();
  const viewer = useViewer();
  const create = useCreateInventory();
  const params = useLocalSearchParams<{ title?: string; partNumber?: string; brand?: string; quantity?: string; unit?: string }>();
  const draft: InventoryDraft = {
    title: typeof params.title === "string" ? params.title : undefined,
    rawPartNumber: typeof params.partNumber === "string" ? params.partNumber : undefined,
    brandText: typeof params.brand === "string" ? params.brand : undefined,
    quantity: typeof params.quantity === "string" && /^[0-9]+$/.test(params.quantity) ? Number(params.quantity) : undefined,
    unit: typeof params.unit === "string" ? params.unit : undefined,
  };

  if (!viewer.ready) {
    return <SignInPrompt icon="box" title={tr("inventory.signInTitle")} body={tr("inventory.signInBodyShort")} />;
  }

  return (
    <Screen scroll header={<ScreenHeader title={tr("inventory.signInTitle")} />} style={{ gap: t.spacing.lg }}>
      <InventoryItemForm
        initialDraft={draft.title || draft.rawPartNumber || draft.brandText ? draft : undefined}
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
