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
  scan: { ios: "text.viewfinder", android: "document_scanner" },
  qr: { ios: "qrcode.viewfinder", android: "qr_code_scanner" },
  mic: { ios: "mic", android: "mic" },
  pin: { ios: "mappin.and.ellipse", android: "location_on" },
  verified: { ios: "checkmark.seal.fill", android: "verified" },
  check: { ios: "checkmark.circle.fill", android: "check_circle" },
  sun: { ios: "sun.max.fill", android: "light_mode" },
  moon: { ios: "moon.fill", android: "dark_mode" },
  contrast: { ios: "circle.lefthalf.filled", android: "contrast" },
  close: { ios: "xmark", android: "close" },
  chevron: { ios: "chevron.right", android: "chevron_right" },
  grid: { ios: "square.grid.2x2", android: "category" },
  logout: { ios: "rectangle.portrait.and.arrow.right", android: "logout" },
  info: { ios: "info.circle", android: "info" },
  warning: { ios: "exclamationmark.triangle", android: "warning" },
  cart: { ios: "cart", android: "shopping_cart" },
  share: { ios: "square.and.arrow.up", android: "share" },
  filter: { ios: "line.3.horizontal.decrease", android: "filter_list" },
  sort: { ios: "arrow.up.arrow.down", android: "swap_vert" },
  minus: { ios: "minus", android: "remove" },
  plus: { ios: "plus", android: "add" },
  trash: { ios: "trash", android: "delete" },
  trending: { ios: "chart.line.uptrend.xyaxis", android: "trending_up" },
  clock: { ios: "clock.arrow.circlepath", android: "history" },
  back: { ios: "chevron.left", android: "arrow_back" },
  tag: { ios: "tag", android: "sell" },
  shield: { ios: "checkmark.shield", android: "verified_user" },
  receipt: { ios: "doc.plaintext", android: "receipt" },
  star: { ios: "star.fill", android: "star" },
  location: { ios: "location.fill", android: "my_location" },
  question: { ios: "questionmark.bubble", android: "contact_support" },
  // Category glyphs
  "cat-bearings": { ios: "circle.circle", android: "radio_button_checked" },
  "cat-belts": { ios: "arrow.triangle.2.circlepath", android: "sync" },
  "cat-sensors": { ios: "sensor", android: "sensors" },
  "cat-valves": { ios: "spigot", android: "valve" },
  "cat-pneumatics": { ios: "wind", android: "air" },
  "cat-hydraulics": { ios: "drop.fill", android: "water_drop" },
  "cat-motors": { ios: "fanblades", android: "mode_fan" },
  "cat-electrical": { ios: "bolt", android: "electric_bolt" },
  "cat-plc": { ios: "cpu", android: "memory" },
  "cat-seals": { ios: "circle.dashed", android: "trip_origin" },
  "cat-transmission": { ios: "gearshape.2", android: "settings" },
  "cat-pumps": { ios: "arrow.up.circle", android: "heat_pump" },
  "cat-filters": { ios: "line.3.horizontal.decrease.circle", android: "filter_alt" },
  "cat-fasteners": { ios: "wrench.and.screwdriver", android: "build" },
  "cat-heating": { ios: "thermometer.medium", android: "thermostat" },
} satisfies Record<string, { ios: SFSymbol; android: AndroidSymbol }>;

export type IconName = keyof typeof icons;

export function Icon({ name, size = 22, color = "foreground", tint }: { name: IconName; size?: number; color?: keyof ThemeColors; tint?: string }) {
  const t = useAppTheme();
  return <SymbolView name={{ ...icons[name], web: icons[name].android }} size={size} tintColor={tint ?? t.colors[color]} />;
}
