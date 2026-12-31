import { AreaChart } from "./charts";

type Point = { t: Date; ms: number | null };

const hhmm = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: process.env.APP_TIMEZONE ?? "Europe/Berlin" });

/** Response times of one monitor as a smooth area chart. */
export function ResponseChart({ points, height = 180, emptyLabel = "Not enough data yet." }: { points: Point[]; height?: number; emptyLabel?: string }) {
  const valid = points.filter((p) => p.ms !== null);
  if (valid.length < 2) return <div className="empty">{emptyLabel}</div>;
  const mid = points[Math.floor(points.length / 2)];
  return (
    <AreaChart
      id="resp"
      height={height}
      label="Response time chart"
      series={[{ values: points.map((p) => p.ms) }]}
      labels={[hhmm(points[0].t), hhmm(mid.t), hhmm(points[points.length - 1].t)]}
    />
  );
}
