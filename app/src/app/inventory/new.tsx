import { router } from "expo-router";
import { useAppTheme } from "@/theme";
import { Screen, ScreenHeader } from "@/components/ui";
import { SignInPrompt } from "@/components/shop/catalog";
import { InventoryItemForm } from "@/components/inventory/item-form";
import { useCreateInventory } from "@/lib/queries";
import { useViewer } from "@/lib/session";

/** Add one stock item manually. Only title + quantity are required. */
export default function NewInventoryItem() {
  const t = useAppTheme();
  const viewer = useViewer();
  const create = useCreateInventory();

  if (!viewer.ready) {
    return <SignInPrompt icon="box" title="Add stock" body="Sign in with your business to list spare parts." />;
  }

  return (
    <Screen scroll header={<ScreenHeader title="Add stock" />} style={{ gap: t.spacing.lg }}>
      <InventoryItemForm
        submitLabel="Add to stock"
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
