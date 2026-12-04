"use client";

import { formatPercent } from "@/lib/format";
import type { DayBar } from "@/lib/uptime";
import { useT } from "./I18nProvider";

function color(uptime: number | null) {
  if (uptime === null) return "var(--border)";
  if (uptime >= 99.9) return "var(--up)";
  if (uptime >= 99) return "var(--warn)";
  return "var(--down)";
}

export function UptimeBars({ bars }: { bars: DayBar[] }) {
  const { t, locale } = useT();
  return (
    <div className="bars" aria-label={t("uptime.daily")}>
      {bars.map((b) => (
        <span
          key={b.day}
          style={{ background: color(b.uptime) }}
          title={`${b.day}: ${b.uptime === null ? t("uptime.noData") : formatPercent(b.uptime, locale)}`}
        />
      ))}
    </div>
  );
}
