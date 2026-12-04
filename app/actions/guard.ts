import { ForbiddenError } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import type { FormState } from "./types";

/** Turns permission errors into a translated form error instead of an error page. */
export async function guarded(fn: () => Promise<FormState>): Promise<FormState> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof ForbiddenError) {
      const { t } = await getT();
      return { error: t("err.forbidden") };
    }
    throw err;
  }
}
