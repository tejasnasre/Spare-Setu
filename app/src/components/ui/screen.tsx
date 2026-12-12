import { ScrollView, View, type ViewProps } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppTheme } from "@/theme";

export type ScreenProps = ViewProps & { scroll?: boolean; padded?: boolean };

export function Screen({ scroll, padded = true, style, children, ...rest }: ScreenProps) {
  const t = useAppTheme();
  const inner = [{ flexGrow: 1, padding: padded ? t.spacing.lg : 0 }, style];
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.background }} edges={["top", "bottom"]}>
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
