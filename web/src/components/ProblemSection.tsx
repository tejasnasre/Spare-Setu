import { AlertTriangle, Clock, FileSpreadsheet, Store } from "lucide-react";

const AFFECTED_GROUPS = [
  {
    icon: AlertTriangle,
    role: "Factory maintenance & procurement",
    pressure:
      "Standing next to a stopped machine, phone in hand. Needs the exact part fast and a GST-clean PO from a verified supplier.",
  },
  {
    icon: Clock,
    role: "SME manufacturers in MIDC & MIHAN",
    pressure:
      "Every hour of downtime delays orders and idles shifts, yet idle spares often sit unused in a neighbouring factory's stores.",
  },
  {
    icon: Store,
    role: "Dealers, suppliers & repair shops",
    pressure:
      "Hold new, surplus, or refurbished stock in Tally, paper registers, or basic Excel files that nearby buyers cannot search.",
  },
] as const;

export function ProblemSection() {
  return (
    <section
      id="problem"
      className="border-b border-[var(--border)] bg-[var(--default)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-5">
            <h2 className="text-2xl font-bold leading-tight tracking-[-0.02em] text-[var(--fg)] sm:text-4xl">
              The missing spare part is usually a few kilometres away.
            </h2>
            <p className="mt-4 text-base leading-7 text-[var(--muted)]">
              A production line can halt completely over one bearing, sensor,
              belt, or valve. The factory that needs it calls around blindly
              and waits days for courier dispatch, while a local dealer or
              neighbouring plant already has it on the shelf.
            </p>
            <div className="mt-6 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="flex items-start gap-3">
                <FileSpreadsheet
                  size={20}
                  className="mt-0.5 shrink-0 text-[var(--accent)]"
                />
                <div>
                  <h3 className="text-sm font-semibold text-[var(--fg)]">
                    Why existing portals fail on the ground
                  </h3>
                  <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
                    Small factories and local counters track stock on paper or
                    in unstructured Excel sheets without standard SKU codes. A
                    part found tomorrow is already too late, so speed and
                    imperfect-data support must work together.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-4 lg:col-span-7">
            {AFFECTED_GROUPS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.role}
                  className="flex items-start gap-4 rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--default)] text-[var(--accent)]">
                    <Icon size={18} />
                  </span>
                  <div>
                    <h3 className="text-base font-semibold text-[var(--fg)]">
                      {item.role}
                    </h3>
                    <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
                      {item.pressure}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
