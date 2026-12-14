import { ScrollView, View, type ViewProps } from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import { useAppTheme } from "@/theme";

export type ScreenProps = ViewProps & { scroll?: boolean; padded?: boolean; edges?: Edge[] };

// Screens under a native stack header pass edges={["bottom"]}: the navigator already
// insets content below the header, so a top safe-area here would double-count it.
export function Screen({ scroll, padded = true, edges = ["top", "bottom"], style, children, ...rest }: ScreenProps) {
  const t = useAppTheme();
  const inner = [{ flexGrow: 1, padding: padded ? t.spacing.lg : 0 }, style];
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.background }} edges={edges}>
      {scroll ? (
        <ScrollView contentContainerStyle={inner} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={inner} {...rest}>
          {children}
        </View>
      )}
    </SafeAreaView>
  );
}
