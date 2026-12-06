"use client";

import { useActionState, useState } from "react";
import { saveMonitor } from "@/app/actions/monitors";
import type { FormState } from "@/app/actions/types";
import { MONITOR_TYPES, type MonitorType } from "@/lib/types";
import { useT } from "./I18nProvider";
import { SubmitButton } from "./SubmitButton";

export type MonitorFormValues = {
  id?: number;
  name: string;
  type: MonitorType;
  url: string;
  hostname: string;
  port: string;
  method: string;
  expectedStatus: string;
  keyword: string;
  keywordMode: "present" | "absent";
  headers: string;
  body: string;
  followRedirects: boolean;
  ignoreTlsErrors: boolean;
  timeoutSec: number;
  intervalSec: number;
  heartbeatGraceSec: number;
  channelIds: number[];
  escalationPolicyId: number | null;
};

const INTERVALS = [60, 120, 300, 600, 1800, 3600, 21600, 86400];

function intervalLabel(sec: number, t: ReturnType<typeof useT>["t"]) {
  if (sec % 86400 === 0) return t("interval.days", { n: sec / 86400 });
  if (sec % 3600 === 0) return t("interval.hours", { n: sec / 3600 });
  if (sec % 60 === 0) return t("interval.minutes", { n: sec / 60 });
  return t("interval.seconds", { n: sec });
}

export function MonitorForm({
  initial,
  channels,
  minInterval,
  policies = [],
  enterprise = false,
}: {
  initial: MonitorFormValues;
  channels: { id: number; name: string; type: string }[];
  minInterval: number;
  policies?: { id: number; name: string }[];
  enterprise?: boolean;
}) {
  const { t } = useT();
  const [state, action] = useActionState<FormState, FormData>(saveMonitor, undefined);
  const [type, setType] = useState<MonitorType>(initial.type);
  const isHttp = type === "http" || type === "keyword";
  const err = (k: string) => state?.fieldErrors?.[k] && <div className="error-text">{state.fieldErrors[k]}</div>;
  const intervals = INTERVALS.filter((s) => s >= minInterval);
  if (!intervals.includes(initial.intervalSec)) intervals.push(initial.intervalSec);

  return (
    <form action={action} className="card">
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <div className="form-grid">
        <div className="field">
          <label htmlFor="type">{t("monitor.form.type")}</label>
          <select id="type" name="type" value={type} onChange={(e) => setType(e.target.value as MonitorType)}>
            {MONITOR_TYPES.filter((mt) => mt !== "external" || enterprise || initial.type === "external").map((mt) => (
              <option key={mt} value={mt}>
                {t(`monitor.type.${mt}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="name">{t("monitor.form.name")}</label>
          <input id="name" name="name" type="text" defaultValue={initial.name} required maxLength={100} />
          {err("name")}
        </div>
      </div>

      {isHttp && (
        <div className="field">
          <label htmlFor="url">{t("monitor.form.url")}</label>
          <input id="url" name="url" type="text" placeholder="https://example.com" defaultValue={initial.url} />
          {err("url")}
        </div>
      )}

      {(type === "ping" || type === "port" || type === "ssl") && (
        <div className="form-grid">
          <div className="field">
            <label htmlFor="hostname">{t("monitor.form.hostname")}</label>
            <input id="hostname" name="hostname" type="text" placeholder="example.com" defaultValue={initial.hostname} />
            {err("hostname")}
          </div>
          {(type === "port" || type === "ssl") && (
            <div className="field">
              <label htmlFor="port">{t("monitor.form.port")}</label>
              <input
                id="port"
                name="port"
                type="number"
                min={1}
                max={65535}
                placeholder={type === "ssl" ? "443" : "22"}
                defaultValue={initial.port}
              />
              {err("port")}
            </div>
          )}
        </div>
      )}

      {type === "keyword" && (
        <div className="form-grid">
          <div className="field">
            <label htmlFor="keyword">{t("monitor.form.keyword")}</label>
            <input id="keyword" name="keyword" type="text" defaultValue={initial.keyword} />
            <div className="hint">{t("monitor.form.keywordHint")}</div>
            {err("keyword")}
          </div>
          <div className="field">
            <label htmlFor="keywordMode">{t("monitor.form.keywordMode")}</label>
            <select id="keywordMode" name="keywordMode" defaultValue={initial.keywordMode}>
              <option value="present">{t("monitor.form.keywordPresent")}</option>
              <option value="absent">{t("monitor.form.keywordAbsent")}</option>
            </select>
          </div>
        </div>
      )}

      {type === "external" ? (
        <>
          <p className="muted small">{t("monitor.externalHint")}</p>
          <input type="hidden" name="intervalSec" value={Math.max(300, initial.intervalSec)} />
        </>
      ) : (
      <div className="form-grid">
        <div className="field">
          <label htmlFor="intervalSec">{type === "heartbeat" ? t("monitor.form.expectedEvery") : t("monitor.form.interval")}</label>
          <select id="intervalSec" name="intervalSec" defaultValue={initial.intervalSec}>
            {intervals.map((s) => (
              <option key={s} value={s}>
                {intervalLabel(s, t)}
              </option>
            ))}
          </select>
          {err("intervalSec")}
        </div>
        {type === "heartbeat" ? (
          <div className="field">
            <label htmlFor="heartbeatGraceSec">{t("monitor.form.grace")}</label>
            <input id="heartbeatGraceSec" name="heartbeatGraceSec" type="number" min={0} defaultValue={initial.heartbeatGraceSec} />
            <div className="hint">{t("monitor.form.graceHint")}</div>
          </div>
        ) : (
          <div className="field">
            <label htmlFor="timeoutSec">{t("monitor.form.timeout")}</label>
            <input id="timeoutSec" name="timeoutSec" type="number" min={1} max={60} defaultValue={initial.timeoutSec} />
          </div>
        )}
      </div>
      )}

      {isHttp && (
        <details style={{ marginBottom: 14 }}>
          <summary style={{ cursor: "pointer", marginBottom: 12 }}>{t("monitor.form.advanced")}</summary>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="method">{t("monitor.form.method")}</label>
              <select id="method" name="method" defaultValue={initial.method}>
                {["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="expectedStatus">{t("monitor.form.statusCodes")}</label>
              <input id="expectedStatus" name="expectedStatus" type="text" defaultValue={initial.expectedStatus} />
              <div className="hint">{t("monitor.form.statusCodesHint")}</div>
              {err("expectedStatus")}
            </div>
          </div>
          <div className="field">
            <label htmlFor="headers">{t("monitor.form.headers")}</label>
            <textarea id="headers" name="headers" placeholder={"Authorization: Bearer …\nX-Custom: value"} defaultValue={initial.headers} />
            {err("headers")}
          </div>
          <div className="field">
            <label htmlFor="body">{t("monitor.form.body")}</label>
            <textarea id="body" name="body" defaultValue={initial.body} />
          </div>
          <div className="field">
            <label className="checkbox">
              <input type="checkbox" name="followRedirects" defaultChecked={initial.followRedirects} /> {t("monitor.form.followRedirects")}
            </label>
            <label className="checkbox">
              <input type="checkbox" name="ignoreTlsErrors" defaultChecked={initial.ignoreTlsErrors} /> {t("monitor.form.ignoreTls")}
            </label>
          </div>
        </details>
      )}
      {!isHttp && (
        <>
          <input type="hidden" name="followRedirects" value="on" />
          <input type="hidden" name="expectedStatus" value={initial.expectedStatus} />
        </>
      )}

      <div className="field">
        <label>{t("nav.channels")}</label>
        {channels.length === 0 ? (
          <div className="muted small">{t("monitor.form.noChannels")}</div>
        ) : (
          channels.map((c) => (
            <label key={c.id} className="checkbox">
              <input type="checkbox" name="channelIds" value={c.id} defaultChecked={initial.channelIds.includes(c.id)} />
              {c.name} <span className="muted small">({c.type})</span>
            </label>
          ))
        )}
      </div>

      {enterprise && (
        <div className="field">
          <label htmlFor="escalationPolicyId">{t("escalation.policy")}</label>
          <select id="escalationPolicyId" name="escalationPolicyId" defaultValue={initial.escalationPolicyId ?? ""}>
            <option value="">{t("escalation.none")}</option>
            {policies.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <div className="hint">{t("escalation.policyHint")}</div>
        </div>
      )}

      {state?.error && <p className="error-text">{state.error}</p>}
      <SubmitButton>{initial.id ? t("common.saveChanges") : t("monitor.create")}</SubmitButton>
    </form>
  );
}
