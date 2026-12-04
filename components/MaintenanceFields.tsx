import type { TFn } from "@/lib/i18n";

export type MaintenanceValues = {
  id?: number;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
  recurrence: string;
  showOnStatusPages: boolean;
  monitorIds: number[];
};

export function MaintenanceFields({ v, monitors, t, timezone }: { v: MaintenanceValues; monitors: { id: number; name: string }[]; t: TFn; timezone: string }) {
  return (
    <>
      {v.id && <input type="hidden" name="id" value={v.id} />}
      <div className="field">
        <label htmlFor="title">{t("sp.title")}</label>
        <input id="title" name="title" type="text" required defaultValue={v.title} placeholder={t("mw.titlePlaceholder")} />
      </div>
      <div className="field">
        <label htmlFor="description">{t("sp.description")}</label>
        <textarea id="description" name="description" defaultValue={v.description} style={{ fontFamily: "inherit" }} />
      </div>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="startsAt">{t("mw.start")}</label>
          <input id="startsAt" name="startsAt" type="datetime-local" required defaultValue={v.startsAt} />
        </div>
        <div className="field">
          <label htmlFor="endsAt">{t("mw.end")}</label>
          <input id="endsAt" name="endsAt" type="datetime-local" required defaultValue={v.endsAt} />
        </div>
      </div>
      <div className="hint" style={{ marginTop: -8, marginBottom: 14 }}>
        {t("mw.timezone", { tz: timezone })}
      </div>
      <div className="field">
        <label htmlFor="recurrence">{t("mw.repeat")}</label>
        <select id="recurrence" name="recurrence" defaultValue={v.recurrence}>
          <option value="none">{t("mw.once")}</option>
          <option value="daily">{t("mw.daily")}</option>
          <option value="weekly">{t("mw.weekly")}</option>
        </select>
      </div>
      <div className="field">
        <label>{t("mw.affected")}</label>
        {monitors.map((m) => (
          <label key={m.id} className="checkbox">
            <input type="checkbox" name="monitorIds" value={m.id} defaultChecked={v.monitorIds.includes(m.id)} /> {m.name}
          </label>
        ))}
      </div>
      <div className="field">
        <label className="checkbox">
          <input type="checkbox" name="showOnStatusPages" defaultChecked={v.showOnStatusPages} /> {t("mw.showOnPages")}
        </label>
        <label className="checkbox">
          <input type="checkbox" name="notify" /> {t("mw.notifySubscribers")}
        </label>
      </div>
    </>
  );
}
