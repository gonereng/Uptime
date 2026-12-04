type Point = { t: Date; ms: number | null };

/** Minimal dependency-free SVG line chart of response times. */
export function ResponseChart({ points, height = 160, emptyLabel = "Not enough data yet." }: { points: Point[]; height?: number; emptyLabel?: string }) {
  const valid = points.filter((p) => p.ms !== null) as { t: Date; ms: number }[];
  if (valid.length < 2) return <div className="empty">{emptyLabel}</div>;
  const width = 1000;
  const pad = 4;
  const t0 = valid[0].t.getTime();
  const t1 = valid[valid.length - 1].t.getTime();
  const max = Math.max(...valid.map((p) => p.ms)) * 1.1 || 1;
  const x = (t: number) => pad + ((t - t0) / Math.max(1, t1 - t0)) * (width - 2 * pad);
  const y = (ms: number) => height - pad - (ms / max) * (height - 2 * pad);
  const line = valid.map((p) => `${x(p.t.getTime()).toFixed(1)},${y(p.ms).toFixed(1)}`).join(" ");
  const area = `${x(t0)},${height - pad} ${line} ${x(t1)},${height - pad}`;
  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={{ width: "100%", height }} role="img" aria-label="Response time chart">
        <polygon points={area} fill="rgb(79 140 255 / .15)" />
        <polyline points={line} fill="none" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="row between small muted">
        <span>{valid[0].t.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span>
        <span>max {Math.round(max / 1.1)} ms</span>
        <span>{valid[valid.length - 1].t.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span>
      </div>
    </div>
  );
}
