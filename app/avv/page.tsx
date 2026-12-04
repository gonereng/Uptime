import Link from "next/link";
import { LegalNotice, Operator } from "@/components/LegalNotice";
import { PublicShell } from "@/components/PublicShell";

export const metadata = { title: "Auftragsverarbeitungsvertrag (AVV)" };

export default async function Avv() {
  return (
    <PublicShell narrow={false}>
      <LegalNotice />
      <h1>Vertrag zur Auftragsverarbeitung (AVV) gemäß Art. 28 DSGVO</h1>
      <p>
        Dieser Vertrag gilt zwischen dem Kunden (Verantwortlicher, „Auftraggeber“) und dem Betreiber dieses Dienstes
        (Auftragsverarbeiter, „Auftragnehmer“). Er wird mit der Registrierung und Annahme bei der Kontoerstellung geschlossen
        und gilt für die Dauer der Nutzung des Dienstes.
      </p>
      <h2>Auftragnehmer</h2>
      <Operator />

      <h2>§ 1 Gegenstand und Dauer</h2>
      <p>
        Gegenstand ist die Bereitstellung eines Dienstes zur Verfügbarkeitsüberwachung (Monitoring), zur Alarmierung und zum
        Betrieb von Statusseiten. Die Dauer entspricht der Laufzeit des Nutzungsvertrags.
      </p>

      <h2>§ 2 Art, Zweck und Umfang der Verarbeitung</h2>
      <ul>
        <li>Datenarten: E-Mail-Adressen und Kontaktdaten von Teammitgliedern und Alarmempfängern, Kennungen von
          Alarmkanälen, Überwachungsziele, Prüfergebnisse, E-Mail-Adressen von Abonnenten der Statusseiten.</li>
        <li>Betroffene: Beschäftigte und Beauftragte des Auftraggebers, Abonnenten seiner Statusseiten.</li>
        <li>Zweck: Durchführung der Überwachung, Versand von Alarmen und Benachrichtigungen, Darstellung von Statusseiten.</li>
      </ul>

      <h2>§ 3 Pflichten des Auftragnehmers</h2>
      <ul>
        <li>Verarbeitung nur auf dokumentierte Weisung des Auftraggebers; die Konfiguration des Dienstes gilt als Weisung.</li>
        <li>Verpflichtung aller mit der Verarbeitung befassten Personen auf Vertraulichkeit.</li>
        <li>Verarbeitung ausschließlich in Rechenzentren in Deutschland.</li>
        <li>Unterstützung des Auftraggebers bei Anfragen Betroffener und bei Pflichten nach Art. 32–36 DSGVO.</li>
        <li>Unverzügliche Meldung von Verletzungen des Schutzes personenbezogener Daten.</li>
        <li>Löschung aller Daten nach Ende des Vertrags; Export vorher jederzeit in den Einstellungen möglich.</li>
        <li>Nachweis der Einhaltung dieser Pflichten und Ermöglichung von Überprüfungen nach angemessener Vorankündigung.</li>
      </ul>

      <h2>§ 4 Technische und organisatorische Maßnahmen (Art. 32 DSGVO)</h2>
      <ul>
        <li>Verschlüsselte Übertragung (TLS) für alle Verbindungen zur Anwendung.</li>
        <li>Passwörter nur als bcrypt-Hash, Sitzungen als gehashte Zufallswerte gespeichert.</li>
        <li>Rollen- und Rechtekonzept (Inhaber, Admin, Bearbeiter, Leser) und Änderungsprotokoll je Organisation.</li>
        <li>Mandantentrennung: Zugriff auf Daten ausschließlich innerhalb der eigenen Organisation.</li>
        <li>Schutz der internen Infrastruktur: Überwachungsanfragen an private und interne Netze werden blockiert.</li>
        <li>Regelmäßige verschlüsselte Datensicherungen an einem getrennten Speicherort in Deutschland.</li>
        <li>Datensparsamkeit: Rohdaten der Prüfungen werden automatisch nach festgelegten Fristen gelöscht.</li>
      </ul>

      <h2>§ 5 Unterauftragsverarbeiter</h2>
      <p>
        Der Auftraggeber stimmt dem Einsatz der unter <Link href="/subprocessors">Unterauftragsverarbeiter</Link> genannten
        Unternehmen zu. Über geplante Änderungen informiert der Auftragnehmer mindestens 30 Tage im Voraus per E-Mail; der
        Auftraggeber kann aus wichtigem datenschutzrechtlichem Grund widersprechen und den Vertrag kündigen.
      </p>

      <h2>§ 6 Rechte des Auftraggebers</h2>
      <p>
        Der Auftraggeber kann jederzeit Auskunft über die verarbeiteten Daten verlangen, Daten exportieren und löschen.
      </p>

      <h2>§ 7 Schlussbestimmungen</h2>
      <p>
        Es gilt deutsches Recht. Sollten einzelne Bestimmungen unwirksam sein, bleibt der übrige Vertrag wirksam. Auf Wunsch
        stellen wir diesen Vertrag auch als unterschriebenes PDF bereit.
      </p>
    </PublicShell>
  );
}
