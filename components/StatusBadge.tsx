"use client";

import type { MonitorStatus } from "@/lib/types";
import { useT } from "./I18nProvider";

export function StatusBadge({ status }: { status: MonitorStatus }) {
  const { t } = useT();
  return <span className={`badge ${status}`}>{t(`status.${status}`)}</span>;
}
