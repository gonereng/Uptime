import { LegalNotice } from "@/components/LegalNotice";
import { PublicShell } from "@/components/PublicShell";
import { Table } from "@/components/Table";
import { subprocessors } from "@/lib/legal";

export const metadata = { title: "Unterauftragsverarbeiter" };

export default async function Subprocessors() {
  return (
    <PublicShell narrow={false}>
      <LegalNotice />
      <h1>Unterauftragsverarbeiter</h1>
      <p>Folgende Unternehmen verarbeiten in unserem Auftrag personenbezogene Daten unserer Kunden:</p>
      <div className="card" style={{ padding: 0 }}>
        <Table>
          <thead>
            <tr>
              <th>Unternehmen</th>
              <th>Zweck</th>
              <th>Ort der Verarbeitung</th>
            </tr>
          </thead>
          <tbody>
            {subprocessors().map((s) => (
              <tr key={s.name}>
                <td>{s.name}</td>
                <td>{s.purpose}</td>
                <td>{s.location}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>
      <p className="muted small">
        Benachrichtigungsdienste (z. B. Slack, Microsoft Teams, Telegram, PagerDuty) werden nur genutzt, wenn Kunden diese
        selbst als Alarmkanal einrichten. Sie sind keine Unterauftragsverarbeiter von uns.
      </p>
    </PublicShell>
  );
}
