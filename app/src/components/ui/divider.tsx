import { View } from "react-native";
import { useAppTheme } from "@/theme";

export function Divider() {
  const t = useAppTheme();
  return <View style={{ height: 1, backgroundColor: t.colors.divider, alignSelf: "stretch" }} />;
}
