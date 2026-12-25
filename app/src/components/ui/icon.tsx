import { Lucide } from "@react-native-vector-icons/lucide/static";
import type { ComponentProps } from "react";
import { useAppTheme, type ThemeColors } from "@/theme";

export type LucideName = ComponentProps<typeof Lucide>["name"];

/**
 * App icon names → Lucide glyphs (https://lucide.dev/icons). One set on every platform so
 * iOS and Android look the same. Add names here instead of using <Lucide> directly in screens.
 */
const icons = {
  home: "house",
  search: "search",
  add: "circle-plus",
  orders: "receipt-text",
  account: "circle-user-round",
  bell: "bell",
  store: "store",
  box: "package",
  truck: "truck",
  bolt: "zap",
  camera: "camera",
  scan: "scan-text",
  qr: "scan-qr-code",
  mic: "mic",
  pin: "map-pin",
  verified: "badge-check",
  check: "circle-check",
  sun: "sun",
  moon: "moon",
  contrast: "contrast",
  close: "x",
  chevron: "chevron-right",
  grid: "layout-grid",
  logout: "log-out",
  info: "info",
  warning: "triangle-alert",
  cart: "shopping-cart",
  share: "share",
  filter: "list-filter",
  sort: "arrow-up-down",
  minus: "minus",
  plus: "plus",
  trash: "trash-2",
  trending: "trending-up",
  clock: "history",
  back: "chevron-left",
  tag: "tag",
  shield: "shield-check",
  lock: "lock",
  receipt: "receipt",
  star: "star",
  location: "locate-fixed",
  question: "message-circle-question-mark",
  message: "message-circle",
  send: "send",
  globe: "globe",
  copy: "copy",
  mail: "mail",
  eye: "eye",
  eyeOff: "eye-off",
  edit: "pencil",
  user: "user-round",
  building: "building-2",
  phone: "phone",
  // Category glyphs
  "cat-bearings": "circle-dot",
  "cat-belts": "refresh-cw",
  "cat-sensors": "radar",
  "cat-valves": "gauge",
  "cat-pneumatics": "wind",
  "cat-hydraulics": "droplet",
  "cat-motors": "fan",
  "cat-electrical": "zap",
  "cat-plc": "cpu",
  "cat-seals": "circle-dashed",
  "cat-transmission": "cog",
  "cat-pumps": "circle-arrow-up",
  "cat-filters": "funnel",
  "cat-fasteners": "wrench",
  "cat-heating": "thermometer",
} satisfies Record<string, LucideName>;

export type IconName = keyof typeof icons;

export function Icon({ name, size = 22, color = "foreground", tint }: { name: IconName; size?: number; color?: keyof ThemeColors; tint?: string }) {
  const t = useAppTheme();
  return <Lucide name={icons[name]} size={size} color={tint ?? t.colors[color]} />;
}
