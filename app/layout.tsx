import type { Metadata } from "next";
import { I18nProvider } from "@/components/I18nProvider";
import { dictionaries } from "@/lib/i18n";
import { getLocale } from "@/lib/i18n/server";
import "@fontsource-variable/inter";
import "@fontsource-variable/inter-tight";
import "@fontsource-variable/jetbrains-mono";
import { getTheme } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: process.env.APP_NAME ?? "Uptime",
  description: "Uptime monitoring hosted in Germany",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const theme = await getTheme();
  return (
    <html lang={locale} data-theme={theme ?? undefined} suppressHydrationWarning>
      <body>
        <I18nProvider locale={locale} dict={dictionaries[locale]}>
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
