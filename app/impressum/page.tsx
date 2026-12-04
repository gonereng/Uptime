import { LegalNotice, Operator } from "@/components/LegalNotice";
import { PublicShell } from "@/components/PublicShell";
import { legal } from "@/lib/legal";

export const metadata = { title: "Impressum" };

export default async function Impressum() {
  return (
    <PublicShell narrow={false}>
      <LegalNotice />
      <h1>Impressum</h1>
      <h2>Angaben gemäß § 5 DDG</h2>
      <Operator />
      {legal.representative && <p>Vertreten durch: {legal.representative}</p>}
      {legal.register && <p>Registereintrag: {legal.register}</p>}
      {legal.vatId && <p>Umsatzsteuer-Identifikationsnummer gemäß § 27a UStG: {legal.vatId}</p>}
      <h2>Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV</h2>
      <p>{legal.representative || legal.name || "[LEGAL_REPRESENTATIVE]"}, Anschrift wie oben.</p>
      <h2>Verbraucherstreitbeilegung</h2>
      <p>
        Wir sind nicht bereit und nicht verpflichtet, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle
        teilzunehmen.
      </p>
      <h2>Statusseiten unserer Kunden</h2>
      <p>
        Statusseiten, die unter unserer Domain oder einer eigenen Domain eines Kunden erreichbar sind, werden von unseren
        Kunden eigenverantwortlich betrieben. Für deren Inhalte ist der jeweilige Kunde verantwortlich.
      </p>
    </PublicShell>
  );
}
