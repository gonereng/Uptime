import { acknowledgeByToken } from "@/app/actions/oncall";
import { PublicShell } from "@/components/PublicShell";
import { sql } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

/** Target of the acknowledge link in alerts. A button (POST), so link scanners in mail clients don't acknowledge. */
export default async function AckPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { t, locale } = await getT();
  const [inc] = await sql<{
    id: number;
    monitorId: number;
    monitorName: string;
    startedAt: Date;
    resolvedAt: Date | null;
    acknowledgedAt: Date | null;
    ackBy: string | null;
    cause: string | null;
  }[]>`
    select i.id, i.monitor_id, m.name as monitor_name, i.started_at, i.resolved_at, i.acknowledged_at, u.email as ack_by, i.cause
    from incidents i join monitors m on m.id = i.monitor_id left join users u on u.id = i.acknowledged_by
    where i.ack_token = ${token}`;
  return (
    <PublicShell next={`/ack/${encodeURIComponent(token)}`}>
      <h1>{t("ack.title")}</h1>
      {!inc ? (
        <div className="card">{t("ack.invalid")}</div>
      ) : (
        <div className="card">
          <p>
            <strong>{inc.monitorName}</strong>
          </p>
          <p className="muted small">
            {t("ack.since", { date: formatDate(inc.startedAt, locale) })}
            {inc.cause && <> · {inc.cause}</>}
          </p>
          {inc.resolvedAt ? (
            <p className="ok-text">{t("ack.resolved", { date: formatDate(inc.resolvedAt, locale) })}</p>
          ) : inc.acknowledgedAt ? (
            <p className="ok-text">
              {t("ack.done", { date: formatDate(inc.acknowledgedAt, locale), who: inc.ackBy ?? t("ack.viaLink") })}
            </p>
          ) : (
            <form action={acknowledgeByToken}>
              <input type="hidden" name="token" value={token} />
              <p className="small">{t("ack.explain")}</p>
              <button type="submit">{t("ack.button")}</button>
            </form>
          )}
          <p className="small" style={{ marginTop: 12 }}>
            <a href={`/dashboard/monitors/${inc.monitorId}/incidents/${inc.id}`}>{t("ack.details")}</a>
          </p>
        </div>
      )}
    </PublicShell>
  );
}
