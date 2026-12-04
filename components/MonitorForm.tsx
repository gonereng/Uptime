"use client";

import { useActionState, useState } from "react";
import { saveMonitor, type MonitorFormState } from "@/app/actions/monitors";
import { MONITOR_TYPE_LABELS, MONITOR_TYPES, type MonitorType } from "@/lib/types";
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
};

const INTERVALS = [
  [60, "1 minute"],
  [120, "2 minutes"],
  [300, "5 minutes"],
  [600, "10 minutes"],
  [1800, "30 minutes"],
  [3600, "1 hour"],
  [21600, "6 hours"],
  [86400, "1 day"],
] as const;

export function MonitorForm({
  initial,
  channels,
  minInterval,
}: {
  initial: MonitorFormValues;
  channels: { id: number; name: string; type: string }[];
  minInterval: number;
}) {
  const [state, action] = useActionState<MonitorFormState, FormData>(saveMonitor, undefined);
  const [type, setType] = useState<MonitorType>(initial.type);
  const isHttp = type === "http" || type === "keyword";
  const err = (k: string) => state?.fieldErrors?.[k] && <div className="error-text">{state.fieldErrors[k]}</div>;
  const intervals = INTERVALS.filter(([s]) => s >= minInterval);
  if (!intervals.some(([s]) => s === initial.intervalSec)) intervals.push([initial.intervalSec, `${initial.intervalSec} seconds`] as never);

  return (
    <form action={action} className="card">
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <div className="form-grid">
        <div className="field">
          <label htmlFor="type">Monitor type</label>
          <select id="type" name="type" value={type} onChange={(e) => setType(e.target.value as MonitorType)}>
            {MONITOR_TYPES.map((t) => (
              <option key={t} value={t}>
                {MONITOR_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="name">Friendly name</label>
          <input id="name" name="name" type="text" defaultValue={initial.name} required maxLength={100} />
          {err("name")}
        </div>
      </div>

      {isHttp && (
        <div className="field">
          <label htmlFor="url">URL</label>
          <input id="url" name="url" type="text" placeholder="https://example.com" defaultValue={initial.url} />
          {err("url")}
        </div>
      )}

      {(type === "ping" || type === "port" || type === "ssl") && (
        <div className="form-grid">
          <div className="field">
            <label htmlFor="hostname">Hostname or IP</label>
            <input id="hostname" name="hostname" type="text" placeholder="example.com" defaultValue={initial.hostname} />
            {err("hostname")}
          </div>
          {(type === "port" || type === "ssl") && (
            <div className="field">
              <label htmlFor="port">Port</label>
              <input
                id="port"
                name="port"
                type="number"
                min={1}
                max={65535}
                placeholder={type === "ssl" ? "443" : "e.g. 22"}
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
            <label htmlFor="keyword">Keyword</label>
            <input id="keyword" name="keyword" type="text" defaultValue={initial.keyword} />
            <div className="hint">Case-insensitive search in the response body.</div>
            {err("keyword")}
          </div>
          <div className="field">
            <label htmlFor="keywordMode">Alert when the keyword is</label>
            <select id="keywordMode" name="keywordMode" defaultValue={initial.keywordMode}>
              <option value="present">missing (it should be present)</option>
              <option value="absent">present (it should be absent)</option>
            </select>
          </div>
        </div>
      )}

      <div className="form-grid">
        <div className="field">
          <label htmlFor="intervalSec">{type === "heartbeat" ? "Expected every" : "Check interval"}</label>
          <select id="intervalSec" name="intervalSec" defaultValue={initial.intervalSec}>
            {intervals.map(([s, label]) => (
              <option key={s} value={s}>
                {label}
              </option>
            ))}
          </select>
          {err("intervalSec")}
        </div>
        {type === "heartbeat" ? (
          <div className="field">
            <label htmlFor="heartbeatGraceSec">Grace period (seconds)</label>
            <input id="heartbeatGraceSec" name="heartbeatGraceSec" type="number" min={0} defaultValue={initial.heartbeatGraceSec} />
            <div className="hint">Extra time before a missed heartbeat counts as down.</div>
          </div>
        ) : (
          <div className="field">
            <label htmlFor="timeoutSec">Timeout (seconds)</label>
            <input id="timeoutSec" name="timeoutSec" type="number" min={1} max={60} defaultValue={initial.timeoutSec} />
          </div>
        )}
      </div>

      {isHttp && (
        <details style={{ marginBottom: 14 }}>
          <summary style={{ cursor: "pointer", marginBottom: 12 }}>Advanced HTTP settings</summary>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="method">HTTP method</label>
              <select id="method" name="method" defaultValue={initial.method}>
                {["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="expectedStatus">Accepted status codes</label>
              <input id="expectedStatus" name="expectedStatus" type="text" defaultValue={initial.expectedStatus} />
              <div className="hint">E.g. 200-299,301</div>
              {err("expectedStatus")}
            </div>
          </div>
          <div className="field">
            <label htmlFor="headers">Custom request headers</label>
            <textarea id="headers" name="headers" placeholder={"Authorization: Bearer …\nX-Custom: value"} defaultValue={initial.headers} />
            {err("headers")}
          </div>
          <div className="field">
            <label htmlFor="body">Request body (for POST/PUT/PATCH)</label>
            <textarea id="body" name="body" defaultValue={initial.body} />
          </div>
          <div className="field">
            <label className="checkbox">
              <input type="checkbox" name="followRedirects" defaultChecked={initial.followRedirects} /> Follow redirects
            </label>
            <label className="checkbox">
              <input type="checkbox" name="ignoreTlsErrors" defaultChecked={initial.ignoreTlsErrors} /> Ignore SSL/TLS errors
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
        <label>Alert channels</label>
        {channels.length === 0 ? (
          <div className="muted small">No alert channels yet. Add one under “Alert channels”.</div>
        ) : (
          channels.map((c) => (
            <label key={c.id} className="checkbox">
              <input type="checkbox" name="channelIds" value={c.id} defaultChecked={initial.channelIds.includes(c.id)} />
              {c.name} <span className="muted small">({c.type})</span>
            </label>
          ))
        )}
      </div>

      {state?.error && <p className="error-text">{state.error}</p>}
      <SubmitButton>{initial.id ? "Save changes" : "Create monitor"}</SubmitButton>
    </form>
  );
}
