"use client";

import { createContext, useContext, useMemo } from "react";
import { interpolate, type Dict, type Locale, type TFn } from "@/lib/i18n";

const Ctx = createContext<{ locale: Locale; dict: Dict } | null>(null);

export function I18nProvider({ locale, dict, children }: { locale: Locale; dict: Dict; children: React.ReactNode }) {
  return <Ctx.Provider value={{ locale, dict }}>{children}</Ctx.Provider>;
}

export function useT(): { t: TFn; locale: Locale } {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useT must be used inside I18nProvider");
  return useMemo(() => ({ locale: ctx.locale, t: (key, vars) => interpolate(ctx.dict[key] ?? key, vars) }), [ctx]);
}
