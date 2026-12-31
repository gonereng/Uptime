import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, CalendarClock, CheckCircle2, Gauge, Minus, PhoneCall, Plus, Radio, Siren, Timer,
} from "lucide-react";
import Link from "next/link";
import { acknowledgeFromDashboard } from "@/app/actions/oncall";
import { AreaChart, Ring, Spark } from "@/components/charts";
import { StatusBadge } from "@/components/StatusBadge";
import { can, getCtx } from "@/lib/auth";
import { sql } from "@/lib/db";
import { APP_TIMEZONE, formatDuration, formatPercent, timeAgo } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { loadSchedules, onCallAt } from "@/lib/oncall";
import { monitorTarget, type Monitor } from "@/lib/types";
import { dailyBars, downtimeWithin, incidentsSince, uptimePercent } from "@/lib/uptime";
import { orgMembers } from "./oncall/data";

const DAY = 86_400_000;

type OpenIncident = {
  id: number; monitorId: number; monitorName: string; startedAt: Date; cause: string | null;
  severity: "critical" | "major" | "minor"; acknowledgedAt: Date | null;
};

function Delta({ value, goodWhenUp, suffix = "" }: { value: number | null; goodWhenUp: boolean; suffix?: string }) {
  if (value === null || !Number.isFinite(value)) return null;
  const flat = Math.abs(value) < 0.005;
  const good = flat ? null : value > 0 === goodWhenUp;
  const Icon = flat ? Minus : value > 0 ? ArrowUpRight : ArrowDownRight;
  const text = `${value > 0 ? "+" : ""}${Math.abs(value) >= 10 ? value.toFixed(0) : value.toFixed(2).replace(/\.?0+$/, "") || "0"}${suffix}`;
  return (
    <span className={`delta ${good === null ? "flat" : good ? "good" : "bad"}`}>
      <Icon size={11} strokeWidth={2.6} />
      {flat ? "±0" : text}
    </span>
  );
}

export default async function OverviewPage() {
  const ctx = await getCtx();
  const { t, locale } = await getT();
  const loc = locale === "de" ? "de-DE" : "en-GB";
  const now = Date.now();

  const monitors = await sql<Monitor[]>`select * from monitors where org_id = ${ctx.org.id} order by name`;
  const ids = monitors.map((m) => m.id);
  const incidents = await incidentsSince(ids, 60);
  const counted = monitors.filter((m) => m.status !== "paused");

  /** Average uptime of the monitors over [now - from, now - to] days. */
  const uptimeWindow = (fromDays: number, toDays = 0): number | null => {
    const vals: number[] = [];
    for (const m of counted) {
      const start = Math.max(now - fromDays * DAY, m.createdAt.getTime());
      const end = now - toDays * DAY;
      if (end <= start) continue;
      const down = downtimeWithin(incidents.get(m.id) ?? [], start, end);
      vals.push(Math.max(0, 100 * (1 - down / ((end - start) / 1000))));
    }
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  };
  const up30 = uptimeWindow(30);
  const upPrev30 = uptimeWindow(60, 30);
  const up24 = uptimeWindow(1);
  const up7 = uptimeWindow(7);

  const counts = { up: 0, down: 0, paused: 0, pending: 0, maintenance: 0 };
  for (const m of monitors) counts[m.status]++;

  const [resp] = ids.length
    ? await sql<{ cur: number | null; prev: number | null }[]>`
        select avg(response_ms) filter (where checked_at > now() - interval '24 hours')::int as cur,
               avg(response_ms) filter (where checked_at <= now() - interval '24 hours')::int as prev
        from check_results where monitor_id in ${sql(ids)} and checked_at > now() - interval '48 hours' and ok`
    : [{ cur: null, prev: null }];
  const hourly = ids.length
    ? await sql<{ h: Date; avg: number | null; p95: number | null }[]>`
        select date_trunc('hour', checked_at) as h, avg(response_ms)::int as avg,
               (percentile_cont(0.95) within group (order by response_ms))::int as p95
        from check_results where monitor_id in ${sql(ids)} and checked_at > now() - interval '24 hours' and ok
        group by 1 order by 1`
    : [];
  const hours: { h: Date; avg: number | null; p95: number | null }[] = [];
  const base = new Date(now);
  base.setMinutes(0, 0, 0);
  for (let i = 23; i >= 0; i--) {
    const h = new Date(base.getTime() - i * 3_600_000);
    const row = hourly.find((r) => r.h.getTime() === h.getTime());
    hours.push({ h, avg: row?.avg ?? null, p95: row?.p95 ?? null });
  }
  const p95All = hourly.length ? Math.max(...hourly.map((r) => r.p95 ?? 0)) : null;

  const [inc] = ids.length
    ? await sql<{ week: number; prevWeek: number; mttr: number | null; month: number }[]>`
        select count(*) filter (where started_at > now() - interval '7 days')::int as week,
               count(*) filter (where started_at <= now() - interval '7 days' and started_at > now() - interval '14 days')::int as prev_week,
               count(*) filter (where started_at > now() - interval '30 days')::int as month,
               extract(epoch from avg(resolved_at - started_at) filter (where resolved_at is not null and started_at > now() - interval '30 days'))::int as mttr
        from incidents where monitor_id in ${sql(ids)} and started_at > now() - interval '30 days'`
    : [{ week: 0, prevWeek: 0, mttr: null, month: 0 }];

  const openIncidents = await sql<OpenIncident[]>`
    select i.id, i.monitor_id, m.name as monitor_name, i.started_at, i.cause, i.severity, i.acknowledged_at
    from incidents i join monitors m on m.id = i.monitor_id
    where m.org_id = ${ctx.org.id} and i.resolved_at is null order by i.started_at desc limit 6`;
  const recent = await sql<{ id: number; monitorId: number; monitorName: string; startedAt: Date; resolvedAt: Date }[]>`
    select i.id, i.monitor_id, m.name as monitor_name, i.started_at, i.resolved_at
    from incidents i join monitors m on m.id = i.monitor_id
    where m.org_id = ${ctx.org.id} and i.resolved_at is not null order by i.resolved_at desc limit ${Math.max(0, 5 - openIncidents.length)}`;

  const [schedules, members] = await Promise.all([loadSchedules(ctx.org.id), orgMembers(ctx.org.id)]);
  const windows = await sql<{ id: number; title: string; startsAt: Date; endsAt: Date; recurrence: string; active: boolean }[]>`
    select w.id, w.title, w.starts_at, w.ends_at, w.recurrence,
           exists(select 1 from active_maintenance a where a.window_id = w.id) as active
    from maintenance_windows w
    where w.org_id = ${ctx.org.id} and (w.recurrence <> 'none' or w.ends_at > now())
    order by w.starts_at limit 3`;
  const [pages] = await sql<{ pages: number; subscribers: number }[]>`
    select (select count(*)::int from status_pages where org_id = ${ctx.org.id}) as pages,
           (select count(*)::int from status_page_subscribers s join status_pages p on p.id = s.status_page_id
              where p.org_id = ${ctx.org.id} and s.confirmed_at is not null) as subscribers`;

  const dateLine = new Intl.DateTimeFormat(loc, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: APP_TIMEZONE })
    .formatToParts(new Date(now))
    .filter((p) => p.type !== "literal")
    .map((p) => p.value)
    .join(" · ");
  const hh = (d: Date) => d.toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit", timeZone: APP_TIMEZONE });
  const listed = [...monitors].sort((a, b) => Number(b.status === "down") - Number(a.status === "down")).slice(0, 8);
  const total = monitors.length || 1;
  const editor = can(ctx, "editor");

  return (
    <>
      <div className="page-head">
        <div>
          <span className="eyebrow">{dateLine}</span>
          <h1>
            {monitors.length === 0 ? (
              <>
                {t("overview.titleEmpty")} <span className="hl">{process.env.APP_NAME ?? "Uptime"}</span>
              </>
            ) : counts.down > 0 ? (
              <>
                <span className="hl-down">{t(counts.down === 1 ? "overview.downOne" : "overview.downMany", { n: counts.down })}</span>{" "}
                {t(counts.down === 1 ? "overview.downRestOne" : "overview.downRest")}
              </>
            ) : (
              <>
                {t("overview.upA")} <span className="hl-up">{t("overview.upB")}</span>
              </>
            )}
          </h1>
          <p className="lede">
            {monitors.length === 0 ? (
              t("overview.ledeEmpty")
            ) : (
              <>
                {t("overview.lede1")} <b>{formatPercent(up30, locale)}</b> {t("overview.lede2", { n: monitors.length })}{" "}
                <b>{t(inc.week === 1 ? "overview.incOne" : "overview.incMany", { n: inc.week })}</b> {t("overview.lede3")}
                {inc.mttr !== null && (
                  <>
                    {" "}
                    {t("overview.lede4")} <b>{formatDuration(inc.mttr)}</b>.
                  </>
                )}
              </>
            )}
          </p>
        </div>
        <div className="actions">
          <Link className="button secondary" href="/dashboard/status-pages">
            <Radio size={16} /> {t("nav.statusPages")}
          </Link>
          <Link className="button secondary hide-sm" href="/dashboard/reports">
            <Gauge size={16} /> {t("nav.reports")}
          </Link>
          {editor && (
            <Link className="button" href="/dashboard/monitors/new">
              <Plus size={16} /> {t("monitor.new")}
            </Link>
          )}
        </div>
      </div>

      <div className="grid-4" style={{ marginBottom: 20 }}>
        <div className="kpi tone-up">
          <div className="kpi-top">
            <span className="kpi-icon"><CheckCircle2 size={16} /></span>
            {t("overview.kpiUp")}
            <span className={`delta ${counts.down ? "bad" : "good"}`}>{counts.down ? `${counts.down} ${t("status.down")}` : "100%"}</span>
          </div>
          <div className="kpi-value">
            {counts.up}
            <small>/ {monitors.length}</small>
          </div>
          <div className="kpi-foot">
            <ArrowUpRight size={13} /> {t("monitor.used")} <b>{monitors.length} / {ctx.limits.monitors}</b>
          </div>
        </div>
        <div className="kpi tone-purple">
          <div className="kpi-top">
            <span className="kpi-icon"><Activity size={16} /></span>
            {t("overview.kpiUptime")}
            <Delta value={up30 !== null && upPrev30 !== null ? up30 - upPrev30 : null} goodWhenUp suffix="%" />
          </div>
          <div className="kpi-value">
            {up30 === null ? "–" : formatPercent(up30, locale).replace("%", "")}
            {up30 !== null && <small>%</small>}
          </div>
          <div className="kpi-foot">
            <Minus size={13} /> {t("overview.prev30")} <b>{formatPercent(upPrev30, locale)}</b>
          </div>
        </div>
        <div className="kpi tone-info">
          <div className="kpi-top">
            <span className="kpi-icon"><Timer size={16} /></span>
            {t("overview.kpiResponse")}
            <Delta value={resp.cur !== null && resp.prev ? ((resp.cur - resp.prev) / resp.prev) * 100 : null} goodWhenUp={false} suffix="%" />
          </div>
          <div className="kpi-value">
            {resp.cur ?? "–"}
            {resp.cur !== null && <small>ms</small>}
          </div>
          <div className="kpi-foot">
            <Minus size={13} /> {t("overview.prev24")} <b>{resp.prev !== null ? `${resp.prev} ms` : "–"}</b>
          </div>
        </div>
        <div className={`kpi ${openIncidents.length ? "tone-down" : "tone-warn"}`}>
          <div className="kpi-top">
            <span className="kpi-icon"><Siren size={16} /></span>
            {t("overview.kpiIncidents")}
            <Delta value={inc.week - inc.prevWeek} goodWhenUp={false} />
          </div>
          <div className="kpi-value">
            {inc.week}
            <small>{t("overview.thisWeek")}</small>
          </div>
          <div className="kpi-foot">
            <Minus size={13} /> MTTR <b>{inc.mttr !== null ? formatDuration(inc.mttr) : "–"}</b>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-head">
          <div>
            <span className="eyebrow">{t("overview.fleet")}</span>
            <h2>{t("overview.fleetTitle")}</h2>
            <div className="sub">{t("overview.fleetSub", { n: monitors.length, checks: counted.length })}</div>
          </div>
          <Link className="link" href="/dashboard/monitors">
            {t("overview.allMonitors")} <ArrowRight size={13} />
          </Link>
        </div>
        <div className="breakdown">
          {(
            [
              ["up", "tone-up", counts.up],
              ["down", "tone-down", counts.down],
              ["maintenance", "tone-info", counts.maintenance],
              ["paused", "tone-warn", counts.paused + counts.pending],
            ] as const
          ).map(([key, tone, n]) => (
            <div key={key} className={tone}>
              <div className="name">{t(`status.${key}`)}{key === "paused" ? ` / ${t("status.pending")}` : ""}</div>
              <div className="num">
                {n}
                <small>{Math.round((n / total) * 100)}%</small>
              </div>
              <div className="meter"><span style={{ width: `${(n / total) * 100}%` }} /></div>
            </div>
          ))}
        </div>
        <hr className="divider" style={{ margin: "24px 0" }} />
        <div className="rings">
          {(
            [
              [up24, "uptime.24h", "overview.ring24", "var(--success)"],
              [up7, "uptime.7d", "overview.ring7", "var(--info)"],
              [up30, "uptime.30d", "overview.ring30", "var(--purple)"],
            ] as const
          ).map(([v, title, sub, color]) => (
            <div className="ring" key={title}>
              <Ring value={v} color={color} label={v === null ? "–" : `${v >= 99.95 ? v.toFixed(v >= 100 ? 0 : 2) : v.toFixed(1)}%`} size={68} />
              <div>
                <strong>{t(title)}</strong>
                <span>{t(sub)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid-3-2" style={{ marginBottom: 20 }}>
        <div className="card">
          <div className="card-head">
            <div>
              <span className="eyebrow">{t("overview.performance")}</span>
              <h2>{t("overview.responseTitle")}</h2>
            </div>
            <div className="chart-legend">
              <span><i /> {t("overview.avg")}</span>
              <span><i className="p95" /> p95</span>
            </div>
          </div>
          {hourly.length < 2 ? (
            <div className="empty">{t("monitor.notEnoughData")}</div>
          ) : (
            <AreaChart
              id="overview"
              label={t("overview.responseTitle")}
              series={[{ values: hours.map((h) => h.avg) }, { values: hours.map((h) => h.p95), dashed: true, color: "var(--t-light)" }]}
              labels={[hh(hours[0].h), hh(hours[6].h), hh(hours[12].h), hh(hours[18].h), hh(hours[23].h)]}
            />
          )}
          <div className="summary-row">
            <div><div className="k">{t("overview.avg24")}</div><div className="v">{resp.cur !== null ? `${resp.cur} ms` : "–"}</div></div>
            <div><div className="k">{t("overview.p95peak")}</div><div className="v">{p95All ? `${p95All} ms` : "–"}</div></div>
            <div><div className="k">{t("overview.incidents30")}</div><div className="v">{inc.month}</div></div>
            <div><div className="k">MTTR</div><div className="v">{inc.mttr !== null ? formatDuration(inc.mttr) : "–"}</div></div>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <h2>{t("nav.incidents")}</h2>
              <div className="sub">{t("overview.incidentsSub", { open: openIncidents.length, month: inc.month })}</div>
            </div>
            <Link className="link" href="/dashboard/incidents">
              {t("overview.viewAll")} <ArrowRight size={13} />
            </Link>
          </div>
          {openIncidents.length === 0 && recent.length === 0 ? (
            <div className="empty" style={{ padding: "36px 10px" }}>
              <div className="empty-icon" style={{ background: "var(--success-soft)", color: "var(--success)" }}><CheckCircle2 size={24} /></div>
              {t("overview.noIncidents")}
            </div>
          ) : (
            <ul className="list">
              {openIncidents.map((i) => (
                <li key={i.id}>
                  <span className="chip-icon tone-down"><Siren size={16} /></span>
                  <div className="grow">
                    <Link className="title" href={`/dashboard/monitors/${i.monitorId}/incidents/${i.id}`}>{i.monitorName}</Link>
                    <span className="meta">
                      <span className={`tag ${i.severity}`}>{t(`severity.${i.severity}`)}</span> {timeAgo(i.startedAt, locale)}
                      {i.cause ? ` · ${i.cause}` : ""}
                    </span>
                  </div>
                  {i.acknowledgedAt ? (
                    <span className="tag">{t("incident.statusAcked")}</span>
                  ) : editor ? (
                    <form action={acknowledgeFromDashboard}>
                      <input type="hidden" name="incidentId" value={i.id} />
                      <button className="small-btn" type="submit">{t("ack.button")}</button>
                    </form>
                  ) : (
                    <span className="tag critical">{t("incident.statusOpen")}</span>
                  )}
                </li>
              ))}
              {recent.map((i) => (
                <li key={i.id}>
                  <span className="chip-icon tone-up"><CheckCircle2 size={16} /></span>
                  <div className="grow">
                    <Link className="title" href={`/dashboard/monitors/${i.monitorId}/incidents/${i.id}`}>{i.monitorName}</Link>
                    <span className="meta">
                      {t("overview.resolvedAfter", { d: formatDuration((i.resolvedAt.getTime() - i.startedAt.getTime()) / 1000) })} · {timeAgo(i.resolvedAt, locale)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="grid-3-2" style={{ marginBottom: 20 }}>
        <div className="card flush">
          <div className="card-head">
            <div>
              <span className="eyebrow">{t("overview.monitorsEyebrow")}</span>
              <h2>{t("nav.monitors")}</h2>
            </div>
            <Link className="link" href="/dashboard/monitors">
              {t("overview.viewAll")} <ArrowRight size={13} />
            </Link>
          </div>
          {monitors.length === 0 ? (
            <div className="empty">
              <div className="empty-icon"><Activity size={24} /></div>
              <p>{t("monitor.empty")}</p>
              {editor && <Link className="button" href="/dashboard/monitors/new">{t("monitor.createFirst")}</Link>}
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t("common.name")}</th>
                    <th>{t("common.status")}</th>
                    <th className="hide-sm">{t("monitors.last30")}</th>
                    <th style={{ textAlign: "right" }}>30d</th>
                  </tr>
                </thead>
                <tbody>
                  {listed.map((m) => {
                    const mi = incidents.get(m.id) ?? [];
                    return (
                      <tr key={m.id}>
                        <td>
                          <Link href={`/dashboard/monitors/${m.id}`}>{m.name}</Link>
                          <div className="muted small mono" style={{ maxWidth: 210, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{monitorTarget(m)}</div>
                        </td>
                        <td><StatusBadge status={m.status} /></td>
                        <td className="hide-sm"><Spark days={dailyBars(mi, m.createdAt, 30)} /></td>
                        <td className="num-cell" style={{ textAlign: "right", fontWeight: 600 }}>{formatPercent(uptimePercent(mi, m.createdAt, 30), locale)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="grid" style={{ alignContent: "start" }}>
          <div className="card">
            <div className="card-head">
              <div>
                <h2>{t("overview.onCallNow")}</h2>
                <div className="sub">{t("overview.schedules", { n: schedules.length })}</div>
              </div>
              <Link className="link" href="/dashboard/oncall">
                {t("overview.manage")} <ArrowRight size={13} />
              </Link>
            </div>
            {schedules.length === 0 ? (
              <p className="muted small" style={{ margin: 0 }}>{t("overview.noSchedules")}</p>
            ) : (
              <ul className="list">
                {schedules.slice(0, 3).map((s) => {
                  const who = members.find((m) => m.id === onCallAt(s).userId)?.email;
                  return (
                    <li key={s.id}>
                      <span className="avatar" style={{ width: 36, height: 36, fontSize: 12 }}>{who ? who.slice(0, 2).toUpperCase() : "–"}</span>
                      <div className="grow">
                        <span className="title">{who ?? "–"}</span>
                        <span className="meta">{s.name}</span>
                      </div>
                      <PhoneCall size={16} color="var(--t-light)" />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <div className="card">
            <div className="card-head">
              <div>
                <h2>{t("nav.maintenance")}</h2>
                <div className="sub">{t("overview.maintenanceSub")}</div>
              </div>
              <Link className="link" href="/dashboard/maintenance">
                {t("overview.manage")} <ArrowRight size={13} />
              </Link>
            </div>
            {windows.length === 0 ? (
              <p className="muted small" style={{ margin: 0 }}>{t("overview.noMaintenance")}</p>
            ) : (
              <ul className="list">
                {windows.map((w) => (
                  <li key={w.id}>
                    <span className={`chip-icon ${w.active ? "tone-info" : ""}`}><CalendarClock size={16} /></span>
                    <div className="grow">
                      <span className="title">{w.title}</span>
                      <span className="meta">
                        {w.active ? t("overview.activeNow") : w.startsAt.toLocaleString(loc, { dateStyle: "medium", timeStyle: "short", timeZone: APP_TIMEZONE })}
                        {w.recurrence !== "none" ? ` · ${t(`mw.${w.recurrence}` as "mw.daily")}` : ""}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="card tone-purple" style={{ background: "linear-gradient(135deg, var(--primary-soft), var(--bg-card) 70%)" }}>
            <div className="row" style={{ gap: 14, flexWrap: "nowrap" }}>
              <span className="kpi-icon" style={{ width: 42, height: 42, borderRadius: 12, background: "var(--bg-card)", color: "var(--primary)" }}><Radio size={20} /></span>
              <div style={{ flex: 1 }}>
                <strong>{t(pages.pages === 1 ? "overview.pagesOne" : "overview.pagesTitle", { n: pages.pages })}</strong>
                <div className="muted small">{t("overview.pagesSub", { n: pages.subscribers })}</div>
              </div>
              <Link className="button secondary small-btn" href="/dashboard/status-pages">{t("overview.open")}</Link>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
