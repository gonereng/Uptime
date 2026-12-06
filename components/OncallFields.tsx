import type { TFn } from "@/lib/i18n";
import { MAX_LEVELS } from "@/lib/oncall";

type Member = { id: number; email: string };
type Named = { id: number; name: string };

const weekdayName = (locale: string, isoDay: number) =>
  new Intl.DateTimeFormat(locale === "de" ? "de-DE" : "en-GB", { weekday: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2024, 0, isoDay)), // 2024-01-01 was a Monday
  );

export type ScheduleValues = {
  id?: number;
  name: string;
  rotation: "daily" | "weekly";
  handoffTime: string;
  handoffWeekday: number;
  startsOn: string;
  participants: number[];
};

/** Fields of the schedule form (inside ActionForm). */
export function ScheduleFields({ v, members, t, locale }: { v: ScheduleValues; members: Member[]; t: TFn; locale: string }) {
  return (
    <>
      {v.id && <input type="hidden" name="id" value={v.id} />}
      <div className="form-grid">
        <div className="field">
          <label htmlFor="name">{t("common.name")}</label>
          <input id="name" name="name" type="text" required maxLength={100} defaultValue={v.name} placeholder={t("oncall.namePlaceholder")} />
        </div>
        <div className="field">
          <label htmlFor="rotation">{t("oncall.rotation")}</label>
          <select id="rotation" name="rotation" defaultValue={v.rotation}>
            <option value="weekly">{t("oncall.weekly")}</option>
            <option value="daily">{t("oncall.daily")}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="handoffWeekday">{t("oncall.handoffDay")}</label>
          <select id="handoffWeekday" name="handoffWeekday" defaultValue={v.handoffWeekday}>
            {[1, 2, 3, 4, 5, 6, 7].map((d) => (
              <option key={d} value={d}>
                {weekdayName(locale, d)}
              </option>
            ))}
          </select>
          <div className="hint">{t("oncall.handoffDayHint")}</div>
        </div>
        <div className="field">
          <label htmlFor="handoffTime">{t("oncall.handoffTime")}</label>
          <input id="handoffTime" name="handoffTime" type="time" required defaultValue={v.handoffTime} />
        </div>
        <div className="field">
          <label htmlFor="startsOn">{t("oncall.startsOn")}</label>
          <input id="startsOn" name="startsOn" type="date" required defaultValue={v.startsOn} />
          <div className="hint">{t("oncall.startsOnHint")}</div>
        </div>
      </div>
      <div className="field">
        <label>{t("oncall.participants")}</label>
        <div className="hint" style={{ marginBottom: 8 }}>
          {t("oncall.participantsHint")}
        </div>
        {members.map((m) => {
          const pos = v.participants.indexOf(m.id);
          return (
            <div className="row" key={m.id} style={{ marginBottom: 6 }}>
              <input
                name={`pos_${m.id}`}
                type="number"
                min={1}
                max={99}
                style={{ width: 70 }}
                defaultValue={pos >= 0 ? pos + 1 : undefined}
                aria-label={t("oncall.position", { email: m.email })}
              />
              <span>{m.email}</span>
            </div>
          );
        })}
      </div>
    </>
  );
}

export type LevelValues = { delayMin: number; userIds: number[]; scheduleIds: number[]; channelIds: number[] };
export type PolicyValues = { id?: number; name: string; repeatCount: number; levels: LevelValues[] };

/** Fields of the escalation policy form: up to MAX_LEVELS levels, empty ones are ignored. */
export function PolicyFields({
  v,
  members,
  schedules,
  channels,
  t,
}: {
  v: PolicyValues;
  members: Member[];
  schedules: Named[];
  channels: Named[];
  t: TFn;
}) {
  const levels = Array.from({ length: MAX_LEVELS }, (_, i) => v.levels[i] ?? { delayMin: 15, userIds: [], scheduleIds: [], channelIds: [] });
  return (
    <>
      {v.id && <input type="hidden" name="id" value={v.id} />}
      <div className="form-grid">
        <div className="field">
          <label htmlFor="name">{t("common.name")}</label>
          <input id="name" name="name" type="text" required maxLength={100} defaultValue={v.name} />
        </div>
        <div className="field">
          <label htmlFor="repeatCount">{t("escalation.repeat")}</label>
          <select id="repeatCount" name="repeatCount" defaultValue={v.repeatCount}>
            {[0, 1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n === 0 ? t("escalation.noRepeat") : t("escalation.repeatN", { n })}
              </option>
            ))}
          </select>
        </div>
      </div>
      {levels.map((l, i) => (
        <fieldset key={i} className="level">
          <legend>{t("escalation.level", { n: i + 1 })}</legend>
          <div className="level-grid">
            <div>
              <div className="label small muted">{t("escalation.schedules")}</div>
              {schedules.length === 0 && <div className="muted small">–</div>}
              {schedules.map((s) => (
                <label className="checkbox" key={s.id}>
                  <input type="checkbox" name={`l${i}_schedules`} value={s.id} defaultChecked={l.scheduleIds.includes(s.id)} /> {s.name}
                </label>
              ))}
            </div>
            <div>
              <div className="label small muted">{t("escalation.users")}</div>
              {members.map((m) => (
                <label className="checkbox" key={m.id}>
                  <input type="checkbox" name={`l${i}_users`} value={m.id} defaultChecked={l.userIds.includes(m.id)} /> {m.email}
                </label>
              ))}
            </div>
            <div>
              <div className="label small muted">{t("escalation.channels")}</div>
              {channels.length === 0 && <div className="muted small">–</div>}
              {channels.map((c) => (
                <label className="checkbox" key={c.id}>
                  <input type="checkbox" name={`l${i}_channels`} value={c.id} defaultChecked={l.channelIds.includes(c.id)} /> {c.name}
                </label>
              ))}
            </div>
          </div>
          <div className="row small" style={{ marginTop: 8 }}>
            {t("escalation.delayPrefix")}
            <input name={`l${i}_delay`} type="number" min={1} max={1440} defaultValue={l.delayMin} style={{ width: 80 }} />
            {t("escalation.delaySuffix")}
          </div>
        </fieldset>
      ))}
    </>
  );
}
