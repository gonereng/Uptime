/** Dependency-free SVG charts in the dashboard style (server-rendered, no client JS). */

const W = 1000;

/** Smooth path through points (Catmull-Rom with control points clamped so the curve never overshoots). */
function smooth(pts: [number, number][]): string {
  if (pts.length === 0) return "";
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const lo = Math.min(p1[1], p2[1]);
    const hi = Math.max(p1[1], p2[1]);
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = Math.min(hi, Math.max(lo, p1[1] + (p2[1] - p0[1]) / 6));
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = Math.min(hi, Math.max(lo, p2[1] - (p3[1] - p1[1]) / 6));
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * exp >= v) return m * exp;
  return 10 * exp;
}

export type Series = { values: (number | null)[]; dashed?: boolean; color?: string; fill?: boolean };

export function AreaChart({
  id, series, labels, height = 220, unit = "ms", label,
}: {
  id: string;
  series: Series[];
  labels: string[];
  height?: number;
  unit?: string;
  label: string;
}) {
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const max = niceMax(Math.max(0, ...all) * 1.08);
  const n = Math.max(...series.map((s) => s.values.length));
  const x = (i: number) => (n <= 1 ? 0 : (i / (n - 1)) * W);
  const y = (v: number) => height - (v / max) * height;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => max * f);
  return (
    <div className="chart" style={{ paddingLeft: 52 }}>
      <div aria-hidden style={{ position: "absolute", left: 0, top: 0, height, width: 46 }}>
        {ticks.map((v) => (
          <span key={v} style={{ position: "absolute", right: 0, top: y(v) - 7, font: "500 11px var(--font-mono)", color: "var(--t-light)" }}>
            {Math.round(v)}
            {unit}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" style={{ width: "100%", height }} role="img" aria-label={label}>
        <defs>
          <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.01" />
          </linearGradient>
        </defs>
        {ticks.map((v) => (
          <line key={v} x1="0" x2={W} y1={y(v)} y2={y(v)} stroke="var(--border-soft)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        ))}
        {series.map((s, si) => {
          // split into runs without gaps
          const runs: [number, number][][] = [];
          let run: [number, number][] = [];
          s.values.forEach((v, i) => {
            if (v === null) {
              if (run.length) runs.push(run);
              run = [];
            } else run.push([x(i), y(v)]);
          });
          if (run.length) runs.push(run);
          const color = s.color ?? "var(--primary)";
          return runs.map((r, ri) => {
            const line = smooth(r);
            return (
              <g key={`${si}-${ri}`}>
                {s.fill !== false && !s.dashed && r.length > 1 && (
                  <path d={`${line} L${r[r.length - 1][0]},${height} L${r[0][0]},${height} Z`} fill={`url(#${id}-fill)`} />
                )}
                <path
                  d={line}
                  fill="none"
                  stroke={color}
                  strokeWidth={s.dashed ? 1.6 : 2.4}
                  strokeDasharray={s.dashed ? "5 5" : undefined}
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            );
          });
        })}
      </svg>
      <div className="axis">
        {labels.map((l, i) => (
          <span key={i}>{l}</span>
        ))}
      </div>
    </div>
  );
}

/** Ring gauge: a percentage drawn as an arc, value in the middle. */
export function Ring({ value, size = 64, color = "var(--primary)", label }: { value: number | null; size?: number; color?: string; label?: string }) {
  const r = size / 2 - 5;
  const c = 2 * Math.PI * r;
  const v = value === null ? 0 : Math.max(0, Math.min(100, value));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border-soft)" strokeWidth="5" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray={`${(v / 100) * c} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" style={{ font: "700 13px var(--font-display)", fill: "var(--t-base)" }}>
        {label ?? `${Math.round(v)}%`}
      </text>
    </svg>
  );
}

/** Tiny per-day uptime bars for table rows. */
export function Spark({ days }: { days: { day: string; uptime: number | null }[] }) {
  return (
    <div className="spark" aria-hidden>
      {days.map((d) => (
        <span
          key={d.day}
          title={d.day}
          style={{
            background:
              d.uptime === null ? "var(--border-soft)" : d.uptime >= 99.9 ? "var(--success)" : d.uptime >= 99 ? "var(--warning)" : "var(--danger)",
            opacity: d.uptime === null ? 1 : 0.85,
          }}
        />
      ))}
    </div>
  );
}
