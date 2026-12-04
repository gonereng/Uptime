import type { TFn } from "@/lib/i18n";

export function IncidentStatusSelect({ t, defaultValue = "investigating" }: { t: TFn; defaultValue?: string }) {
  return (
    <select id="status" name="status" defaultValue={defaultValue}>
      {(["investigating", "identified", "monitoring", "resolved"] as const).map((s) => (
        <option key={s} value={s}>
          {t(`incident.status.${s}`)}
        </option>
      ))}
    </select>
  );
}
