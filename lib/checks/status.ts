/** Parses specs like "200-299,301,302" and tests a status code against it. */
export function parseStatusSpec(spec: string): [number, number][] | null {
  const ranges: [number, number][] = [];
  for (const raw of spec.split(",")) {
    const part = raw.trim();
    if (!part) continue;
    const m = /^(\d{3})(?:\s*-\s*(\d{3}))?$/.exec(part);
    if (!m) return null;
    const lo = Number(m[1]);
    const hi = m[2] ? Number(m[2]) : lo;
    if (lo < 100 || hi > 599 || lo > hi) return null;
    ranges.push([lo, hi]);
  }
  return ranges.length ? ranges : null;
}

export function statusMatches(code: number, spec: string): boolean {
  const ranges = parseStatusSpec(spec) ?? [[200, 399]];
  return ranges.some(([lo, hi]) => code >= lo && code <= hi);
}
