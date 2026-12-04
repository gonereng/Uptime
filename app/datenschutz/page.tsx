import Link from "next/link";
import { LegalNotice, Operator } from "@/components/LegalNotice";
import { PublicShell } from "@/components/PublicShell";
import { legal, subprocessors } from "@/lib/legal";
import { billingEnabled } from "@/lib/plans";

export const metadata = { title: "Datenschutzerklärung" };

export default async function Datenschutz() {
  const raw = process.env.RAW_RETENTION_DAYS ?? "30";
  return (
    <PublicShell narrow={false}>
      <LegalNotice />
      <h1>Datenschutzerklärung</h1>

      <h2>1. Verantwortlicher</h2>
      <Operator />
      {legal.dpo && <p>Datenschutzbeauftragter: {legal.dpo}</p>}

      <h2>2. Das Wichtigste in Kürze</h2>
      <ul>
        <li>Alle Daten werden ausschließlich auf Servern in Deutschland verarbeitet.</li>
        <li>Wir setzen keine Tracking- oder Marketing-Cookies und keine Analyse-Dienste Dritter ein.</li>
        <li>Wir binden keine externen Schriftarten, Skripte oder CDNs ein.</li>
        <li>Statusseiten setzen keine Cookies. Seitenaufrufe werden nur als Tageszahl gezählt, ohne IP-Adresse.</li>
      </ul>

      <h2>3. Hosting</h2>
      <p>
        Unser Dienst wird bei {subprocessors()[0].name} betrieben. Mit dem Hoster besteht ein Vertrag zur
        Auftragsverarbeitung nach Art. 28 DSGVO. Beim Aufruf unserer Seiten verarbeitet der Webserver technisch notwendige
        Daten (IP-Adresse, Zeitpunkt, angeforderte Adresse, Browserkennung), um die Seite auszuliefern und Angriffe abzuwehren
        (Art. 6 Abs. 1 lit. f DSGVO). Diese Daten werden nicht dauerhaft gespeichert und nicht mit anderen Daten
        zusammengeführt.
      </p>

      <h2>4. Kundenkonto</h2>
      <p>
        Für die Registrierung verarbeiten wir Ihre E-Mail-Adresse, ein verschlüsseltes (gehashtes) Passwort, Ihre
        Spracheinstellung und den Namen Ihrer Organisation. Rechtsgrundlage ist die Vertragserfüllung (Art. 6 Abs. 1 lit. b
        DSGVO). Die Daten werden gespeichert, bis Sie Ihr Konto löschen; dies ist jederzeit in den Einstellungen möglich.
        Dort können Sie Ihre Daten auch als JSON-Datei exportieren (Art. 15 und Art. 20 DSGVO). Zur Bestätigung Ihrer
        E-Mail-Adresse und zum Zurücksetzen des Passworts senden wir Ihnen E-Mails mit einmalig gültigen Links. Konten, deren
        E-Mail-Adresse nicht innerhalb von 7 Tagen bestätigt wird, löschen wir automatisch.
      </p>

      <h2>5. Überwachungsdaten</h2>
      <p>
        Für die Überwachung speichern wir die von Ihnen angegebenen Ziele (URLs, Hostnamen) sowie die Ergebnisse der Prüfungen
        (Zeitpunkt, Antwortzeit, Statuscode, Fehlermeldung). Einzelne Prüfergebnisse werden nach {raw} Tagen gelöscht,
        Tageszusammenfassungen und Störungen werden für die Verfügbarkeitsstatistik bis zu 25 Monate aufbewahrt.
      </p>

      <h2>6. Benachrichtigungen</h2>
      <p>
        Alarme versenden wir an die von Ihnen eingerichteten Kanäle. Wenn Sie Dienste wie Slack, Microsoft Teams, Telegram,
        Discord, PagerDuty oder Opsgenie verbinden, übermitteln wir den Alarmtext (Name des Monitors, Ziel, Fehlerursache) an
        diese Anbieter. Dies geschieht in Ihrem Auftrag; für die Datenverarbeitung bei diesen Anbietern gelten deren
        Datenschutzbestimmungen. Einige dieser Anbieter verarbeiten Daten außerhalb der EU.
      </p>

      <h2>7. Abonnements von Statusseiten</h2>
      <p>
        Wenn Sie eine Statusseite abonnieren, speichern wir Ihre E-Mail-Adresse und den Zeitpunkt der Bestätigung. Wir
        verwenden das Double-Opt-in-Verfahren: Erst nach Klick auf den Bestätigungslink erhalten Sie Benachrichtigungen.
        Rechtsgrundlage ist Ihre Einwilligung (Art. 6 Abs. 1 lit. a DSGVO), die Sie jederzeit über den Abmeldelink in jeder
        E-Mail widerrufen können. Verantwortlich für die Statusseite ist der jeweilige Betreiber; wir verarbeiten die Daten als
        Auftragsverarbeiter.
      </p>

      <h2>8. Cookies</h2>
      <p>
        Wir verwenden ausschließlich technisch notwendige Cookies (§ 25 Abs. 2 Nr. 2 TDDDG): ein Sitzungs-Cookie nach der
        Anmeldung und ein Cookie für die gewählte Sprache. Eine Einwilligung ist dafür nicht erforderlich.
      </p>

      <h2>9. Empfänger und Unterauftragsverarbeiter</h2>
      <p>
        Eine aktuelle Liste finden Sie unter <Link href="/subprocessors">Unterauftragsverarbeiter</Link>.
      </p>

      <h2>10. Ihre Rechte</h2>
      <p>
        Sie haben das Recht auf Auskunft (Art. 15), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der
        Verarbeitung (Art. 18), Datenübertragbarkeit (Art. 20) und Widerspruch (Art. 21 DSGVO). Wenden Sie sich dazu an{" "}
        {legal.email || "[LEGAL_EMAIL]"}. Sie haben außerdem das Recht, sich bei einer Datenschutz-Aufsichtsbehörde zu
        beschweren (Art. 77 DSGVO).
      </p>

      {billingEnabled() && (
        <>
          <h2>11. Zahlungsabwicklung</h2>
          <p>
            Kostenpflichtige Tarife rechnen wir über Stripe ab (Stripe Payments Europe, Ltd., 1 Grand Canal Street Lower,
            Dublin, Irland). Zahlungsdaten (z. B. Kartennummer, IBAN) geben Sie direkt bei Stripe ein; wir erhalten sie
            nicht. Wir übermitteln Stripe Ihre E-Mail-Adresse, den Namen Ihrer Organisation und den gewählten Tarif.
            Rechtsgrundlage ist die Vertragserfüllung (Art. 6 Abs. 1 lit. b DSGVO). Rechnungsdaten bewahren wir wegen
            gesetzlicher Aufbewahrungspflichten (§ 147 AO, § 257 HGB) bis zu 10 Jahre auf, auch nach Löschung Ihres Kontos
            (Art. 6 Abs. 1 lit. c DSGVO). Stripe kann Daten auch in den USA verarbeiten; Grundlage sind das EU-US Data
            Privacy Framework und Standardvertragsklauseln.
          </p>
        </>
      )}
    </PublicShell>
  );
}
