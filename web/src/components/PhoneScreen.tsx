import Image from "next/image";
import type { AppScreen } from "@/config/media";

/** A real app capture in a thin bezel. The WebP already has rounded, transparent corners. */
export function PhoneScreen({
  screen,
  preload = false,
  className = "",
}: {
  screen: AppScreen;
  preload?: boolean;
  className?: string;
}) {
  return (
    <div className={`phone ${className}`}>
      <Image src={screen.src} alt={screen.alt} width={800} height={1785} preload={preload} />
    </div>
  );
}
