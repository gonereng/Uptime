/** Normalizes incoming alert webhooks (Alertmanager, Grafana, generic) to trigger/resolve. */
export type ParsedEvent = { action: "trigger" | "resolve"; summary: string; severity: "critical" | "major" | "minor" };

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

export function mapSeverity(s: unknown): ParsedEvent["severity"] {
  const v = String(s ?? "").toLowerCase();
  if (["critical", "crit", "page", "high", "p1", "error", "emergency", "fatal"].includes(v)) return "critical";
  if (["minor", "info", "low", "p4", "p5", "notice"].includes(v)) return "minor";
  return "major";
}

type Alert = { status?: string; labels?: Record<string, string>; annotations?: Record<string, string> };

export function parseEvent(body: Record<string, unknown>): ParsedEvent | null {
  // Generic: {"action": "trigger"|"resolve", "summary": "...", "severity": "critical"}
  const action = str(body.action) ?? str(body.event_action) ?? str(body.event_type);
  if (action) {
    const a = action.toLowerCase();
    const kind = ["trigger", "triggered", "firing", "down", "alert"].includes(a) ? "trigger" : ["resolve", "resolved", "ok", "up", "recover"].includes(a) ? "resolve" : null;
    if (!kind) return null;
    return { action: kind, summary: (str(body.summary) ?? str(body.message) ?? str(body.title) ?? (kind === "trigger" ? "Alert" : "Resolved")).slice(0, 500), severity: mapSeverity(body.severity) };
  }
  // Alertmanager and Grafana: {"status": "firing"|"resolved", "alerts": [...], "commonLabels": ..., "commonAnnotations": ...}
  const status = str(body.status)?.toLowerCase();
  if (status === "firing" || status === "resolved") {
    const alerts = Array.isArray(body.alerts) ? (body.alerts as Alert[]) : [];
    const firing = alerts.filter((a) => a.status !== "resolved");
    const labels = (body.commonLabels as Record<string, string>) ?? firing[0]?.labels ?? {};
    const ann = (body.commonAnnotations as Record<string, string>) ?? firing[0]?.annotations ?? {};
    const first = firing[0] ?? alerts[0];
    const summary =
      str(ann.summary) ?? str(first?.annotations?.summary) ?? str(body.title) ?? str(labels.alertname) ?? str(first?.labels?.alertname) ?? "Alert";
    const extra = firing.length > 1 ? ` (+${firing.length - 1})` : "";
    // a grouped notification is "firing" while any alert in it still fires
    const kind = status === "firing" && (alerts.length === 0 || firing.length > 0) ? "trigger" : "resolve";
    const sev = labels.severity ?? first?.labels?.severity;
    return { action: kind, summary: `${summary}${extra}`.slice(0, 500), severity: mapSeverity(sev) };
  }
  return null;
}
