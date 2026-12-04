import type { Metadata } from "next";
import { I18nProvider } from "@/components/I18nProvider";
import { dictionaries } from "@/lib/i18n";
import { getLocale } from "@/lib/i18n/server";
import "./globals.css";

export const metadata: Metadata = {
  title: process.env.APP_NAME ?? "Uptime",
  description: "Uptime monitoring hosted in Germany",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale}>
      <body>
        <I18nProvider locale={locale} dict={dictionaries[locale]}>
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
