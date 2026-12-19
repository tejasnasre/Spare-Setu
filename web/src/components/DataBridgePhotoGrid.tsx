import Image from "next/image";
import { DATABRIDGE_SCREENSHOTS } from "@/config/media";

export function DataBridgePhotoGrid() {
  return (
    <section
      id="databridge"
      className="scroll-mt-16 border-b border-[var(--border)] bg-[var(--default)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-bold tracking-[-0.025em] text-[var(--fg)] sm:text-4xl">
            DataBridge desktop screenshots
          </h2>
          <p className="mt-3 text-base leading-7 text-[var(--muted)]">
            A Windows PySide6 desktop app that turns messy Excel stock
            registers into clean, duplicate-free Spare Setu inventory.
          </p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {DATABRIDGE_SCREENSHOTS.map((shot) => (
            <figure
              key={shot.id}
              className="overflow-hidden rounded-[14px] border border-[var(--border)] bg-[var(--surface)]"
            >
              <div className="relative aspect-[16/10] w-full border-b border-[var(--border)] bg-[var(--default)]">
                <Image
                  src={shot.imageSrc}
                  alt={shot.imageAlt}
                  fill
                  sizes="(max-width: 768px) 100vw, 50vw"
                  className="object-cover"
                />
              </div>
              <figcaption className="p-5">
                <h3 className="text-base font-bold text-[var(--fg)]">
                  {shot.title}
                </h3>
                <p className="mt-1.5 text-sm leading-6 text-[var(--muted)]">
                  {shot.caption}
                </p>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
