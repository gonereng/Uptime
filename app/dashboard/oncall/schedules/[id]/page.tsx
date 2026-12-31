import Link from "next/link";
import { notFound } from "next/navigation";
import { addOverride, deleteOverride, deleteSchedule, saveSchedule } from "@/app/actions/oncall";
import { ActionForm } from "@/components/ActionForm";
import { EnterpriseUpsell } from "@/components/EnterpriseUpsell";
import { ScheduleFields } from "@/components/OncallFields";
import { Table } from "@/components/Table";
import { can, getCtx } from "@/lib/auth";
import { formatDate, toLocalInput } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { loadSchedules, onCallAt, upcomingShifts } from "@/lib/oncall";
import { orgMembers } from "../../data";

export default async function SchedulePage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getCtx();
  const { t, locale } = await getT();
  if (!ctx.limits.enterprise) return <EnterpriseUpsell t={t} />;
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [s] = await loadSchedules(ctx.org.id, [id]);
  if (!s) notFound();
  const members = await orgMembers(ctx.org.id);
  const email = (uid: number | null) => members.find((m) => m.id === uid)?.email ?? "–";
  const editor = can(ctx, "editor");
  const now = onCallAt(s);
  const shifts = upcomingShifts(s, 8);
  const inAWeek = new Date(Date.now() + 7 * 86_400_000);

  return (
    <>
      <p className="small">
        <Link href="/dashboard/oncall">← {t("nav.oncall")}</Link>
      </p>
      <h1>{s.name}</h1>
      <div className="card">
        {t("oncall.now")}: <span className="oncall-now">{email(now.userId)}</span>{" "}
        {now.overrideId && <span className="tag">{t("oncall.override")}</span>}
      </div>

      <h2>{t("oncall.upcoming")}</h2>
      <div className="card" style={{ padding: 0 }}>
        <Table>
          <tbody>
            {shifts.map((sh) => (
              <tr key={sh.start.toISOString()}>
                <td className="small">
                  {formatDate(sh.start, locale)} – {formatDate(sh.end, locale)}
                </td>
                <td>{email(sh.userId)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>

      <h2>{t("oncall.overrides")}</h2>
      <p className="muted small">{t("oncall.overridesHint")}</p>
      {s.overrides.length > 0 && (
        <div className="card" style={{ padding: 0 }}>
          <Table>
            <tbody>
              {s.overrides.map((o) => (
                <tr key={o.id}>
                  <td className="small">
                    {formatDate(o.startsAt, locale)} – {formatDate(o.endsAt, locale)}
                  </td>
                  <td>{email(o.userId)}</td>
                  <td style={{ textAlign: "right" }}>
                    {editor && (
                      <form action={deleteOverride}>
                        <input type="hidden" name="id" value={o.id} />
                        <input type="hidden" name="scheduleId" value={s.id} />
                        <button className="secondary small-btn" type="submit">
                          {t("common.remove")}
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
      {editor && (
        <ActionForm action={addOverride} submitLabel={t("oncall.addOverride")} resetOnSuccess>
          <input type="hidden" name="scheduleId" value={s.id} />
          <div className="form-grid">
            <div className="field">
              <label htmlFor="userId">{t("oncall.who")}</label>
              <select id="userId" name="userId">
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.email}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="startsAt">{t("oncall.overrideFrom")}</label>
              <input id="startsAt" name="startsAt" type="datetime-local" required defaultValue={toLocalInput(new Date())} />
            </div>
            <div className="field">
              <label htmlFor="endsAt">{t("oncall.overrideTo")}</label>
              <input id="endsAt" name="endsAt" type="datetime-local" required defaultValue={toLocalInput(inAWeek)} />
            </div>
          </div>
        </ActionForm>
      )}

      {editor && (
        <>
          <h2>{t("common.edit")}</h2>
          <ActionForm action={saveSchedule} submitLabel={t("common.save")}>
            <ScheduleFields
              t={t}
              locale={locale}
              members={members}
              v={{
                id: s.id,
                name: s.name,
                rotation: s.rotation,
                handoffTime: s.handoffTime.slice(0, 5),
                handoffWeekday: s.handoffWeekday,
                startsOn: s.startsOn,
                participants: s.participants,
              }}
            />
          </ActionForm>
          <form action={deleteSchedule} style={{ marginTop: 16 }}>
            <input type="hidden" name="id" value={s.id} />
            <button className="danger" type="submit">
              {t("common.delete")}
            </button>
          </form>
        </>
      )}
    </>
  );
}
