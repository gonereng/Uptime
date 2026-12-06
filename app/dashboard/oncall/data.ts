import { sql } from "@/lib/db";

export const orgMembers = (orgId: number) =>
  sql<{ id: number; email: string }[]>`
    select u.id, u.email from memberships m join users u on u.id = m.user_id where m.org_id = ${orgId} order by u.email`;

export const orgSchedules = (orgId: number) =>
  sql<{ id: number; name: string }[]>`select id, name from oncall_schedules where org_id = ${orgId} order by name`;

export const orgChannels = (orgId: number) =>
  sql<{ id: number; name: string }[]>`select id, name from alert_channels where org_id = ${orgId} order by name`;
