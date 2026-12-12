import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import BottomSheet, { BottomSheetBackdrop, BottomSheetView, type BottomSheetBackdropProps } from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppTheme } from "@/theme";

type Props = {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
};

/**
 * Themed @gorhom/bottom-sheet, driven by an `open` boolean.
 * Render it as the LAST child of a screen (it overlays the screen, not the tab bar).
 * Sizes to its content; swipe down or tap the backdrop to close.
 *
 * Mounted only while open: it mounts at index 0 (animates in) and unmounts after the close
 * animation. Opening an already-mounted sheet imperatively (snapToIndex / BottomSheetModal.present)
 * was silently ignored on our RN 0.88 + Reanimated 4.7 build, so we don't rely on it.
 * Needs <GestureHandlerRootView> at the root (src/app/_layout.tsx).
 */
export function Sheet({ open, onClose, children }: Props) {
  const t = useAppTheme();
  const insets = useSafeAreaInsets();
  const ref = useRef<BottomSheet>(null);
  const [mounted, setMounted] = useState(open);

  // Mount on open during render (not in an effect).
  if (open && !mounted) setMounted(true);

  // Closed from outside (e.g. a "Close" button): animate out, then onClose unmounts.
  useEffect(() => {
    if (!open && mounted) ref.current?.close();
  }, [open, mounted]);

  const backdrop = useCallback(
    (p: BottomSheetBackdropProps) => <BottomSheetBackdrop {...p} appearsOnIndex={0} disappearsOnIndex={-1} pressBehavior="close" />,
    [],
  );

  if (!mounted) return null;

  return (
    <BottomSheet
      ref={ref}
      index={0}
      enablePanDownToClose
      onClose={() => {
        setMounted(false);
        if (open) onClose();
      }}
      backdropComponent={backdrop}
      backgroundStyle={{ backgroundColor: t.colors.overlay, borderRadius: t.radius.xl }}
      handleIndicatorStyle={{ backgroundColor: t.colors.border, width: 40 }}
      keyboardBlurBehavior="restore"
    >
      <BottomSheetView style={{ paddingHorizontal: t.spacing.lg, paddingBottom: insets.bottom + t.spacing.lg, gap: t.spacing.md }}>
        {children}
      </BottomSheetView>
    </BottomSheet>
  );
}
