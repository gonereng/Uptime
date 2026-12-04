/** Operator details for the legal pages, configured via environment variables. */
const env = (k: string) => (process.env[k] ?? "").trim();
const lines = (k: string) => env(k).split(/\\n|\n|\|/).map((s) => s.trim()).filter(Boolean);

export const legal = {
  name: env("LEGAL_NAME"),
  address: lines("LEGAL_ADDRESS"),
  email: env("LEGAL_EMAIL"),
  phone: env("LEGAL_PHONE"),
  representative: env("LEGAL_REPRESENTATIVE"),
  register: env("LEGAL_REGISTER"),
  vatId: env("LEGAL_VAT_ID"),
  dpo: env("LEGAL_DPO"),
  reviewed: env("LEGAL_REVIEWED") === "true",
  configured: !!env("LEGAL_NAME") && !!env("LEGAL_ADDRESS") && !!env("LEGAL_EMAIL"),
};

export type Subprocessor = { name: string; purpose: string; location: string };

export function subprocessors(): Subprocessor[] {
  const list: Subprocessor[] = [
    {
      name: env("HOSTING_PROVIDER") || "Hetzner Online GmbH, Industriestr. 25, 91710 Gunzenhausen",
      purpose: "Hosting (Server, Datenbank, Backups)",
      location: "Deutschland",
    },
  ];
  if (env("STRIPE_SECRET_KEY")) {
    list.push({ name: "Stripe Payments Europe, Ltd., Dublin, Irland", purpose: "Zahlungsabwicklung, Rechnungen", location: "EU (Irland), USA (DPF)" });
  }
  if (env("MAIL_PROVIDER")) list.push({ name: env("MAIL_PROVIDER"), purpose: "E-Mail-Versand", location: env("MAIL_PROVIDER_LOCATION") || "EU" });
  // Additional entries: "Name|Zweck|Ort;Name|Zweck|Ort"
  for (const entry of env("SUBPROCESSORS").split(";").map((s) => s.trim()).filter(Boolean)) {
    const [name, purpose = "", location = ""] = entry.split("|").map((s) => s.trim());
    list.push({ name, purpose, location });
  }
  return list;
}
