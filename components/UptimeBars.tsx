import { formatPercent } from "@/lib/format";
import type { DayBar } from "@/lib/uptime";

function color(uptime: number | null) {
  if (uptime === null) return "var(--border)";
  if (uptime >= 99.9) return "var(--up)";
  if (uptime >= 99) return "var(--warn)";
  return "var(--down)";
}

export function UptimeBars({ bars }: { bars: DayBar[] }) {
  return (
    <div className="bars" aria-label="Daily uptime">
      {bars.map((b) => (
        <span key={b.day} style={{ background: color(b.uptime) }} title={`${b.day}: ${b.uptime === null ? "no data" : formatPercent(b.uptime)}`} />
      ))}
    </div>
  );
}
