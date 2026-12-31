import { changeRole, inviteMember, removeMember, revokeInvite } from "@/app/actions/team";
import { ActionForm } from "@/components/ActionForm";
import { Table } from "@/components/Table";
import { can, getCtx, type Role } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { limits } from "@/lib/limits";

export default async function TeamPage() {
  const ctx = await getCtx();
  const { t, locale } = await getT();
  const admin = can(ctx, "admin");
  const members = await sql<{ userId: number; email: string; role: Role; createdAt: Date; twofa: boolean }[]>`
    select m.user_id, u.email, m.role, m.created_at, u.totp_enabled_at is not null as twofa from memberships m join users u on u.id = m.user_id
    where m.org_id = ${ctx.org.id} order by m.created_at`;
  const invites = await sql<{ id: number; email: string; role: Role; expiresAt: Date }[]>`
    select id, email, role, expires_at from invitations where org_id = ${ctx.org.id} and expires_at > now() order by created_at`;
  const roles: Role[] = can(ctx, "owner") ? ["owner", "admin", "editor", "viewer"] : ["admin", "editor", "viewer"];
  return (
    <>
      <h1>{t("nav.team")}</h1>
      <p className="muted">
        {t("team.usage", { used: members.length + invites.length, max: ctx.limits.members, org: ctx.org.name })}
      </p>
      <div className="card" style={{ padding: 0 }}>
        <Table>
          <thead>
            <tr>
              <th>{t("auth.email")}</th>
              <th>{t("team.role")}</th>
              <th>{t("team.since")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.userId}>
                <td>
                  {m.email} {m.userId === ctx.user.id && <span className="muted small">({t("team.you")})</span>}{" "}
                  {m.twofa && <span className="tag">2FA</span>}
                </td>
                <td>
                  {admin && m.userId !== ctx.user.id && (m.role !== "owner" || can(ctx, "owner")) ? (
                    <ActionForm action={changeRole} submitLabel={t("common.save")} submitClass="secondary small-btn" className="row">
                      <input type="hidden" name="userId" value={m.userId} />
                      <select name="role" defaultValue={m.role} style={{ width: "auto" }}>
                        {roles.map((r) => (
                          <option key={r} value={r}>
                            {t(`role.${r}`)}
                          </option>
                        ))}
                      </select>
                    </ActionForm>
                  ) : (
                    t(`role.${m.role}`)
                  )}
                </td>
                <td className="muted small">{formatDate(m.createdAt, locale)}</td>
                <td style={{ textAlign: "right" }}>
                  {(m.userId === ctx.user.id || (admin && (m.role !== "owner" || can(ctx, "owner")))) && (
                    <ActionForm
                      action={removeMember}
                      submitLabel={m.userId === ctx.user.id ? t("team.leave") : t("common.remove")}
                      submitClass="danger small-btn"
                      className="inline-form"
                    >
                      <input type="hidden" name="userId" value={m.userId} />
                    </ActionForm>
                  )}
                </td>
              </tr>
            ))}
            {invites.map((i) => (
              <tr key={`i${i.id}`}>
                <td className="muted">{i.email}</td>
                <td className="muted">{t(`role.${i.role}`)}</td>
                <td className="muted small">{t("team.invitedUntil", { date: formatDate(i.expiresAt, locale) })}</td>
                <td style={{ textAlign: "right" }}>
                  {admin && (
                    <form action={revokeInvite} className="inline-form">
                      <input type="hidden" name="id" value={i.id} />
                      <button className="danger small-btn" type="submit">
                        {t("team.revoke")}
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>

      {admin && (
        <>
          <h2>{t("team.invite")}</h2>
          <ActionForm action={inviteMember} submitLabel={t("team.sendInvite")} resetOnSuccess>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="email">{t("auth.email")}</label>
                <input id="email" name="email" type="email" required />
              </div>
              <div className="field">
                <label htmlFor="role">{t("team.role")}</label>
                <select id="role" name="role" defaultValue="editor">
                  {(["admin", "editor", "viewer"] as const).map((r) => (
                    <option key={r} value={r}>
                      {t(`role.${r}`)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </ActionForm>
        </>
      )}

      <h2>{t("team.rolesTitle")}</h2>
      <div className="card small">
        {(["owner", "admin", "editor", "viewer"] as const).map((r) => (
          <p key={r}>
            <strong>{t(`role.${r}`)}:</strong> {t(`role.${r}.desc`)}
          </p>
        ))}
      </div>
    </>
  );
}
