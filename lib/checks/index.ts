import type { Monitor } from "../types";
import { checkHttp } from "./http";
import { checkPing } from "./ping";
import { checkPort } from "./port";
import { checkSsl } from "./ssl";
import type { CheckResult } from "./types";

export type { CheckResult } from "./types";

export async function runCheck(m: Monitor): Promise<CheckResult> {
  switch (m.type) {
    case "http":
    case "keyword":
      return checkHttp(m);
    case "port":
      return checkPort(m);
    case "ping":
      return checkPing(m);
    case "ssl":
      return checkSsl(m);
    case "heartbeat":
    case "external":
      throw new Error("Heartbeat and external monitors are passive and not checked by the worker");
  }
}
