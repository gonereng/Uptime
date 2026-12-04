import de from "./de";
import en from "./en";

export const LOCALES = ["de", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export type TKey = keyof typeof en;
export type Dict = Record<TKey, string>;
export type TVars = Record<string, string | number>;
export type TFn = (key: TKey, vars?: TVars) => string;

export const dictionaries: Record<Locale, Dict> = { en, de };

export function interpolate(text: string, vars?: TVars): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export function translator(locale: Locale): TFn {
  const dict = dictionaries[locale] ?? en;
  return (key, vars) => interpolate(dict[key] ?? en[key] ?? key, vars);
}

export function isLocale(v: unknown): v is Locale {
  return v === "de" || v === "en";
}

/** Picks de or en from an Accept-Language header (German first, as we are a German service). */
export function localeFromHeader(acceptLanguage: string | null | undefined): Locale {
  if (!acceptLanguage) return "de";
  const first = acceptLanguage.split(",")[0]?.trim().toLowerCase() ?? "";
  return first.startsWith("de") || first === "" || first === "*" ? "de" : first.startsWith("en") ? "en" : "en";
}
