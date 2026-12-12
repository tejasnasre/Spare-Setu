import { SymbolView, type AndroidSymbol } from "expo-symbols";
import type { SFSymbol } from "sf-symbols-typescript";
import { useAppTheme, type ThemeColors } from "@/theme";

/** One name → SF Symbol on iOS, Material Symbol on Android/web. Add pairs here as needed. */
const icons = {
  home: { ios: "house", android: "home" },
  search: { ios: "magnifyingglass", android: "search" },
  add: { ios: "plus.circle.fill", android: "add_circle" },
  orders: { ios: "doc.text", android: "receipt_long" },
  account: { ios: "person.crop.circle", android: "person" },
  bell: { ios: "bell", android: "notifications" },
  store: { ios: "storefront", android: "storefront" },
  box: { ios: "shippingbox", android: "inventory_2" },
  truck: { ios: "truck.box", android: "local_shipping" },
  bolt: { ios: "bolt.fill", android: "bolt" },
  camera: { ios: "camera", android: "photo_camera" },
  mic: { ios: "mic", android: "mic" },
  pin: { ios: "mappin.and.ellipse", android: "location_on" },
  verified: { ios: "checkmark.seal.fill", android: "verified" },
  check: { ios: "checkmark.circle.fill", android: "check_circle" },
  close: { ios: "xmark", android: "close" },
  chevron: { ios: "chevron.right", android: "chevron_right" },
  grid: { ios: "square.grid.2x2", android: "category" },
  logout: { ios: "rectangle.portrait.and.arrow.right", android: "logout" },
  info: { ios: "info.circle", android: "info" },
  warning: { ios: "exclamationmark.triangle", android: "warning" },
} satisfies Record<string, { ios: SFSymbol; android: AndroidSymbol }>;

export type IconName = keyof typeof icons;

export function Icon({ name, size = 22, color = "foreground", tint }: { name: IconName; size?: number; color?: keyof ThemeColors; tint?: string }) {
  const t = useAppTheme();
  return <SymbolView name={{ ...icons[name], web: icons[name].android }} size={size} tintColor={tint ?? t.colors[color]} />;
}
