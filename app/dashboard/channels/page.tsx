import { deleteChannel } from "@/app/actions/channels";
import { ChannelForm, TestChannelButton } from "@/components/ChannelForm";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { CHANNEL_TYPE_LABELS, type AlertChannel } from "@/lib/types";

function describe(c: AlertChannel): string {
  switch (c.type) {
    case "email":
      return c.config.email;
    case "telegram":
      return `chat ${c.config.chatId}`;
    case "webhook":
      return c.config.url;
    default:
      return new URL(c.config.webhookUrl).host;
  }
}

export default async function ChannelsPage() {
  const user = await requireUser();
  const channels = await sql<(AlertChannel & { monitors: number })[]>`
    select c.*, (select count(*)::int from monitor_channels mc where mc.channel_id = c.id) as monitors
    from alert_channels c where c.user_id = ${user.id} order by c.name`;
  return (
    <>
      <h1>Alert channels</h1>
      <div className="card" style={{ padding: 0, marginBottom: 24 }}>
        {channels.length === 0 ? (
          <div className="empty">No alert channels yet.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Destination</th>
                <th>Monitors</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {channels.map((c) => (
                <tr key={c.id}>
                  <td>{c.name}</td>
                  <td>{CHANNEL_TYPE_LABELS[c.type]}</td>
                  <td className="muted mono small">{describe(c)}</td>
                  <td>{c.monitors}</td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    <TestChannelButton id={c.id} />{" "}
                    <form action={deleteChannel} className="inline-form">
                      <input type="hidden" name="id" value={c.id} />
                      <button className="danger" type="submit">
                        Delete
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <h2>Add a channel</h2>
      <ChannelForm hasDefaultTelegramBot={!!process.env.TELEGRAM_BOT_TOKEN} />
    </>
  );
}
