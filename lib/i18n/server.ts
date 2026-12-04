import { cookies, headers } from "next/headers";
import { getUser } from "../auth";
import { isLocale, localeFromHeader, translator, type Locale, type TFn } from ".";

export async function getLocale(): Promise<Locale> {
  const user = await getUser();
  if (user) return user.language;
  const cookie = (await cookies()).get("lang")?.value;
  if (isLocale(cookie)) return cookie;
  return localeFromHeader((await headers()).get("accept-language"));
}

export async function getT(): Promise<{ t: TFn; locale: Locale }> {
  const locale = await getLocale();
  return { t: translator(locale), locale };
}
