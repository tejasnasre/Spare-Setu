import type { ReactElement, ReactNode } from "react";
import { ScrollView, View, type ViewProps } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import { useAppTheme } from "@/theme";

export type ScreenProps = ViewProps & {
  scroll?: boolean;
  /** Keep focused inputs above the keyboard (native keyboard-controller scroll view). */
  keyboard?: boolean;
  padded?: boolean;
  edges?: Edge[];
  /** Fixed header rendered above the (scrollable) content, inside the safe area. */
  header?: ReactNode;
  refreshControl?: ReactElement;
};

// No native headers anywhere: screens own their top safe-area here. When a screen
// renders its own header via `header`, pass edges={["top", "bottom"]} (the default)
// so the header sits below the status bar and content scrolls beneath it.
export function Screen({ scroll, keyboard, padded = true, edges = ["top", "bottom"], header, refreshControl, style, children, ...rest }: ScreenProps) {
  const t = useAppTheme();
  const inner = [{ flexGrow: 1, padding: padded ? t.spacing.lg : 0 }, style];
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.background }} edges={edges}>
      {header ? (
        <View style={{ paddingHorizontal: padded ? t.spacing.lg : 0, paddingTop: t.spacing.sm }}>{header}</View>
      ) : null}
      {scroll ? (
        keyboard ? (
          <KeyboardAwareScrollView
            style={{ flex: 1 }}
            contentContainerStyle={inner}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            bottomOffset={24}
            mode="layout"
            showsVerticalScrollIndicator={false}
            refreshControl={refreshControl}
          >
            {children}
          </KeyboardAwareScrollView>
        ) : (
          <ScrollView contentContainerStyle={inner} keyboardShouldPersistTaps="handled" refreshControl={refreshControl}>
            {children}
          </ScrollView>
        )
      ) : (
        <View style={inner} {...rest}>
          {children}
        </View>
      )}
    </SafeAreaView>
  );
}
