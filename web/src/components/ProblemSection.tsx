const ECOSYSTEM_GAPS = [
  {
    who: "Maintenance & procurement",
    now: "Line stops over one part; waits days for courier quotes.",
    withSetu: "Posts request in <60s; compares local quotes by ETA & GST.",
  },
  {
    who: "SME plants in MIDC & MIHAN",
    now: "Idle spares sit in stores while neighbours stall.",
    withSetu: "Lists surplus stock so local plants supply each other.",
  },
  {
    who: "Dealers & repair shops",
    now: "Stock lives on paper or Excel sheets with no SKU codes.",
    withSetu: "DataBridge maps any column and alerts category dealers.",
  },
] as const;

export function ProblemSection() {
  return (
    <section id="problem" className="piece-2">
      <div className="context space-y-4">
        <h2 className="text-2xl font-bold tracking-[-0.025em] text-[var(--fg)] sm:text-4xl">
          The missing spare part is nearby
        </h2>
        <p className="text-base leading-7 text-[var(--muted)]">
          <strong className="font-semibold text-[var(--fg)]">
            Problem 2:
          </strong>{" "}
          A production line can stop completely over one bearing, sensor, belt,
          or valve. Every hour down costs money and idles workers, while the
          same part sits unused a few kilometres away.
        </p>
        <p className="text-sm leading-6 text-[var(--fg)]">
          Because small factories and dealers keep stock on paper or in basic
          spreadsheets, the solution must work with imperfect data, respond in
          minutes, and grow outward from one industrial area.
        </p>
      </div>

      <div className="work overflow-x-auto rounded-[14px] border border-[var(--border)] bg-[var(--surface)]">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead className="border-b border-[var(--border)] bg-[var(--default)] text-[var(--muted)]">
            <tr>
              <th className="px-4 py-3 font-semibold text-[var(--fg)]">
                Who is affected
              </th>
              <th className="px-4 py-3 font-semibold">Today</th>
              <th className="px-4 py-3 font-semibold text-[var(--fg)]">
                With Spare Setu
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {ECOSYSTEM_GAPS.map((row) => (
              <tr key={row.who}>
                <td className="px-4 py-3 font-semibold text-[var(--fg)]">
                  {row.who}
                </td>
                <td className="px-4 py-3 text-[var(--muted)]">{row.now}</td>
                <td className="px-4 py-3 text-[var(--fg)]">{row.withSetu}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
