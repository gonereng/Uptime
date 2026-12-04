"use client";

import { switchOrg } from "@/app/actions/team";

export function OrgSwitcher({ orgs, current }: { orgs: { id: number; name: string }[]; current: number }) {
  if (orgs.length < 2) return <span className="org-name">{orgs.find((o) => o.id === current)?.name}</span>;
  return (
    <form action={switchOrg} className="inline-form">
      <select
        name="orgId"
        defaultValue={current}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="org-select"
        aria-label="Organization"
      >
        {orgs.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </form>
  );
}
