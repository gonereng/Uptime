import type { MonitorStatus } from "@/lib/types";

const LABELS: Record<MonitorStatus, string> = { up: "Up", down: "Down", pending: "Pending", paused: "Paused" };

export function StatusBadge({ status }: { status: MonitorStatus }) {
  return <span className={`badge ${status}`}>{LABELS[status]}</span>;
}
