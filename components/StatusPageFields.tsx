import type { TFn } from "@/lib/i18n";
import type { PlanLimits } from "@/lib/plans";

export type StatusPageValues = {
  id?: number;
  title: string;
  slug: string;
  description: string;
  language: string;
  customDomain: string;
  accentColor: string;
  hideBranding: boolean;
  noindex: boolean;
  subscribersEnabled: boolean;
  notifyOnDowntime: boolean;
  hasLogo: boolean;
  monitorIds: number[];
};

/** Server-rendered fields of the status page form (used inside ActionForm). */
export function StatusPageFields({
  v,
  monitors,
  t,
  appHost,
  features,
}: {
  v: StatusPageValues;
  monitors: { id: number; name: string }[];
  t: TFn;
  appHost: string;
  features: Pick<PlanLimits, "customDomain" | "whiteLabel" | "subscribers">;
}) {
  const upgrade = <span className="tag">{t("billing.teamOnly")}</span>;
  return (
    <>
      {v.id && <input type="hidden" name="id" value={v.id} />}
      <div className="form-grid">
        <div className="field">
          <label htmlFor="title">{t("sp.title")}</label>
          <input id="title" name="title" type="text" defaultValue={v.title} required />
        </div>
        <div className="field">
          <label htmlFor="slug">{t("sp.slug")}</label>
          <input id="slug" name="slug" type="text" defaultValue={v.slug} required placeholder="my-company" />
          <div className="hint">{t("sp.slugHint")}</div>
        </div>
      </div>
      <div className="field">
        <label htmlFor="description">{t("sp.description")}</label>
        <textarea id="description" name="description" defaultValue={v.description} style={{ fontFamily: "inherit" }} />
      </div>
      <div className="field">
        <label>{t("sp.monitors")}</label>
        {monitors.length === 0 && <div className="muted small">{t("monitor.empty")}</div>}
        {monitors.map((m) => (
          <label key={m.id} className="checkbox">
            <input type="checkbox" name="monitorIds" value={m.id} defaultChecked={v.monitorIds.includes(m.id)} />
            {m.name}
          </label>
        ))}
      </div>

      <h2>{t("sp.appearance")}</h2>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="language">{t("sp.language")}</label>
          <select id="language" name="language" defaultValue={v.language}>
            <option value="de">Deutsch</option>
            <option value="en">English</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="accentColor">{t("sp.accent")}</label>
          <input id="accentColor" name="accentColor" type="text" defaultValue={v.accentColor} placeholder="#4f8cff" pattern="#[0-9a-fA-F]{6}" />
        </div>
      </div>
      <div className="field">
        <label htmlFor="logo">{t("sp.logo")}</label>
        <input id="logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp" />
        <div className="hint">{t("sp.logoHint")}</div>
        {v.hasLogo && (
          <label className="checkbox">
            <input type="checkbox" name="removeLogo" /> {t("sp.removeLogo")}
          </label>
        )}
      </div>
      <div className="field">
        <label className="checkbox">
          <input type="checkbox" name="hideBranding" defaultChecked={v.hideBranding} disabled={!features.whiteLabel} /> {t("sp.hideBranding")}{" "}
          {!features.whiteLabel && upgrade}
        </label>
        <label className="checkbox">
          <input type="checkbox" name="noindex" defaultChecked={v.noindex} /> {t("sp.noindex")}
        </label>
      </div>

      <h2>
        {t("sp.customDomain")} {!features.customDomain && upgrade}
      </h2>
      <div className="field">
        <input id="customDomain" name="customDomain" type="text" defaultValue={v.customDomain} placeholder="status.example.de" disabled={!features.customDomain} />
        <div className="hint">{t("sp.customDomainHint", { host: appHost })}</div>
      </div>

      <h2>
        {t("sp.subscribers")} {!features.subscribers && upgrade}
      </h2>
      <div className="field">
        <label className="checkbox">
          <input type="checkbox" name="subscribersEnabled" defaultChecked={v.subscribersEnabled} disabled={!features.subscribers} /> {t("sp.subscribersEnabled")}
        </label>
        <label className="checkbox">
          <input type="checkbox" name="notifyOnDowntime" defaultChecked={v.notifyOnDowntime} disabled={!features.subscribers} /> {t("sp.notifyOnDowntime")}
        </label>
      </div>
    </>
  );
}
