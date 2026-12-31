import { deleteChannel } from "@/app/actions/channels";
import { ChannelForm, TestChannelButton } from "@/components/ChannelForm";
import { Table } from "@/components/Table";
import { can, getCtx } from "@/lib/auth";
import { describeChannel } from "@/lib/channels";
import { sql } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import { CHANNEL_TYPE_LABELS, type AlertChannel } from "@/lib/types";

export default async function ChannelsPage() {
  const ctx = await getCtx();
  const { t } = await getT();
  const editor = can(ctx, "editor");
  const channels = await sql<(AlertChannel & { monitors: number })[]>`
    select c.*, (select count(*)::int from monitor_channels mc where mc.channel_id = c.id) as monitors
    from alert_channels c where c.org_id = ${ctx.org.id} order by c.name`;
  return (
    <>
      <h1>{t("nav.channels")}</h1>
      <p className="muted">{t("channel.intro")}</p>
      <div className="card" style={{ padding: 0, marginBottom: 24 }}>
        {channels.length === 0 ? (
          <div className="empty">{t("channel.empty")}</div>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>{t("common.name")}</th>
                <th>{t("channel.type")}</th>
                <th>{t("channel.destination")}</th>
                <th>{t("nav.monitors")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {channels.map((c) => (
                <tr key={c.id}>
                  <td>{c.name}</td>
                  <td>{CHANNEL_TYPE_LABELS[c.type]}</td>
                  <td className="muted mono small">{describeChannel(c.type, c.config)}</td>
                  <td>{c.monitors}</td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    {editor && (
                      <>
                        <TestChannelButton id={c.id} />{" "}
                        <form action={deleteChannel} className="inline-form">
                          <input type="hidden" name="id" value={c.id} />
                          <button className="danger small-btn" type="submit">
                            {t("common.delete")}
                          </button>
                        </form>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </div>
      {editor && (
        <>
          <h2>{t("channel.addTitle")}</h2>
          <ChannelForm hasDefaultTelegramBot={!!process.env.TELEGRAM_BOT_TOKEN} />
        </>
      )}
    </>
  );
}
