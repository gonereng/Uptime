import Link from "next/link";
import { LegalNotice, Operator } from "@/components/LegalNotice";
import { PublicShell } from "@/components/PublicShell";
import { PLAN_LIMITS, TRIAL_DAYS } from "@/lib/plans";

export const metadata = { title: "Allgemeine Geschäftsbedingungen" };

/** Template for B2B terms. Must be reviewed by a lawyer before use (see LEGAL_REVIEWED). */
export default async function Agb() {
  return (
    <PublicShell narrow={false}>
      <LegalNotice />
      <h1>Allgemeine Geschäftsbedingungen (AGB)</h1>
      <h2>Anbieter</h2>
      <Operator />

      <h2>§ 1 Geltungsbereich</h2>
      <p>
        Diese AGB gelten für alle Verträge über die Nutzung des Dienstes zwischen dem Anbieter und seinen Kunden. Das Angebot
        richtet sich ausschließlich an Unternehmer im Sinne von § 14 BGB, juristische Personen des öffentlichen Rechts und
        öffentlich-rechtliche Sondervermögen. Abweichende Bedingungen des Kunden gelten nicht, auch wenn der Anbieter ihnen
        nicht ausdrücklich widerspricht.
      </p>

      <h2>§ 2 Leistungen</h2>
      <p>
        Der Anbieter stellt einen Dienst zur Verfügbarkeitsüberwachung von Websites und Servern, zur Alarmierung und zum
        Betrieb von Statusseiten bereit. Der Umfang ergibt sich aus dem gewählten Tarif (Anzahl der Monitore,
        Prüfintervall, Statusseiten, Teammitglieder und Funktionen). Die Prüfungen erfolgen von einem Standort in
        Deutschland. Der Anbieter schuldet die Durchführung der Prüfungen mit der verkehrsüblichen Sorgfalt, nicht die
        Erkennung jedes Ausfalls; Fehlalarme und nicht erkannte Ausfälle können insbesondere bei Netzwerkstörungen
        zwischen dem Standort des Anbieters und dem Ziel auftreten.
      </p>

      <h2>§ 3 Vertragsschluss, Testphase und kostenloser Tarif</h2>
      <p>
        Der Vertrag kommt mit der Registrierung zustande. Neue Kunden können den größten Tarif {TRIAL_DAYS} Tage kostenlos
        testen; die Testphase endet automatisch und geht ohne Zahlung in den kostenlosen Tarif über (bis zu{" "}
        {PLAN_LIMITS.free.monitors} Monitore). Ein kostenpflichtiger Tarif wird durch Abschluss der Bestellung im
        Zahlungsdialog gebucht.
      </p>

      <h2>§ 4 Preise und Zahlung</h2>
      <p>
        Es gelten die bei der Bestellung angezeigten Preise zuzüglich der gesetzlichen Umsatzsteuer. Die Vergütung ist für
        den gewählten Abrechnungszeitraum (monatlich oder jährlich) im Voraus fällig und wird über den Zahlungsdienstleister
        Stripe eingezogen. Rechnungen werden elektronisch bereitgestellt. Bei Zahlungsverzug kann der Anbieter den Zugang
        nach erfolgloser Mahnung auf den kostenlosen Tarif beschränken.
      </p>

      <h2>§ 5 Laufzeit, Kündigung, Tarifwechsel</h2>
      <p>
        Kostenpflichtige Tarife verlängern sich um den gewählten Abrechnungszeitraum, wenn sie nicht vor dessen Ende gekündigt
        werden. Die Kündigung ist jederzeit im Kundenkonto zum Ende des laufenden Zeitraums möglich. Bei einem Wechsel in
        einen höheren Tarif wird anteilig abgerechnet. Nach dem Ende eines kostenpflichtigen Tarifs gelten die Grenzen des
        kostenlosen Tarifs; Monitore über der Grenze werden pausiert, aber nicht gelöscht.
      </p>

      <h2>§ 6 Pflichten des Kunden</h2>
      <p>
        Der Kunde darf nur Systeme überwachen, zu deren Überwachung er berechtigt ist. Er darf den Dienst nicht für Angriffe,
        Lasttests oder das Ausspähen fremder Systeme nutzen und hält seine Zugangsdaten geheim.
      </p>

      <h2>§ 7 Verfügbarkeit</h2>
      <p>
        Der Anbieter bemüht sich um eine hohe Verfügbarkeit des Dienstes. Wartungsarbeiten werden nach Möglichkeit
        angekündigt. Ein bestimmter Verfügbarkeitswert ist nur geschuldet, wenn er gesondert vereinbart wurde.
      </p>

      <h2>§ 8 Haftung</h2>
      <p>
        Der Anbieter haftet unbeschränkt bei Vorsatz und grober Fahrlässigkeit sowie bei Verletzung von Leben, Körper oder
        Gesundheit. Bei leichter Fahrlässigkeit haftet er nur bei Verletzung wesentlicher Vertragspflichten und begrenzt auf
        den vertragstypischen, vorhersehbaren Schaden, höchstens auf die vom Kunden in den letzten zwölf Monaten gezahlte
        Vergütung. Die Haftung nach dem Produkthaftungsgesetz bleibt unberührt.
      </p>

      <h2>§ 9 Datenschutz</h2>
      <p>
        Soweit der Anbieter personenbezogene Daten im Auftrag des Kunden verarbeitet, gilt der{" "}
        <Link href="/avv">Vertrag zur Auftragsverarbeitung</Link>. Im Übrigen gilt die{" "}
        <Link href="/datenschutz">Datenschutzerklärung</Link>.
      </p>

      <h2>§ 10 Änderungen der AGB</h2>
      <p>
        Der Anbieter kann diese AGB mit einer Ankündigungsfrist von sechs Wochen per E-Mail ändern. Widerspricht der Kunde
        nicht innerhalb dieser Frist, gelten die Änderungen als angenommen; auf diese Folge wird in der Ankündigung
        hingewiesen. Bei Widerspruch kann jede Partei den Vertrag zum Wirksamwerden der Änderung kündigen.
      </p>

      <h2>§ 11 Schlussbestimmungen</h2>
      <p>
        Es gilt das Recht der Bundesrepublik Deutschland unter Ausschluss des UN-Kaufrechts. Gerichtsstand ist, soweit
        zulässig, der Sitz des Anbieters.
      </p>
    </PublicShell>
  );
}
