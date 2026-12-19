import { Globe2, Layers, MapPin, MessageSquareLock } from "lucide-react";

const ROLLOUT_STAGES = [
  {
    area: "MIDC Hingna (Pilot)",
    detail:
      "Start with 10–15 factories and 5–8 local dealers. Onboard existing Excel sheets via DataBridge and verify KYB documents the same day.",
  },
  {
    area: "Butibori & MIHAN",
    detail:
      "Flip the industrial_area is_live flag with zero code changes. Radius-based matching naturally bridges adjacent estates for urgent or rare parts.",
  },
  {
    area: "Kalmeshwar & beyond",
    detail:
      "Every unfulfilled request becomes a local demand signal, recommending high-demand spares for dealers to keep on the shelf.",
  },
] as const;

const SAFEGUARDS = [
  {
    icon: Globe2,
    title: "English, मराठी & हिन्दी",
    desc: "Full mobile UI localization with Noto Sans Devanagari and device-matched formatting.",
  },
  {
    icon: MessageSquareLock,
    title: "Contact masking before order",
    desc: "Phone numbers and emails stay hidden in chat until an order is confirmed.",
  },
  {
    icon: Layers,
    title: "SMS fallback for offline shops",
    desc: "Suppliers without the app receive Brevo transactional SMS alerts for line-down requests.",
  },
] as const;

export function EcosystemRolloutSection() {
  return (
    <section
      id="rollout"
      className="border-b border-[var(--border)] bg-[var(--bg)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-bold tracking-[-0.02em] text-[var(--fg)] sm:text-4xl">
            Start with one industrial estate, expand by radius
          </h2>
          <p className="mt-3 text-base leading-7 text-[var(--muted)]">
            Spare Setu does not need nationwide coverage on day one. Category
            and brand routing ensures even a small cluster of dealers receives
            relevant requests immediately.
          </p>
        </div>

        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {ROLLOUT_STAGES.map((stage) => (
            <div
              key={stage.area}
              className="rounded-[14px] border border-[var(--border)] bg-[var(--default)] p-5"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--fg)]">
                <MapPin size={16} className="shrink-0 text-[var(--accent)]" />
                {stage.area}
              </div>
              <p className="mt-2.5 text-sm leading-6 text-[var(--muted)]">
                {stage.detail}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {SAFEGUARDS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="flex items-start gap-3.5 rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5"
              >
                <Icon
                  size={18}
                  className="mt-0.5 shrink-0 text-[var(--accent)]"
                />
                <div>
                  <h3 className="text-sm font-semibold text-[var(--fg)]">
                    {item.title}
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
                    {item.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
