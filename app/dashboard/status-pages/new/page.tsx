import { StatusPageForm } from "@/components/StatusPageForm";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";

export default async function NewStatusPage() {
  const user = await requireUser();
  const monitors = await sql<{ id: number; name: string }[]>`select id, name from monitors where user_id = ${user.id} order by name`;
  return (
    <>
      <h1>New status page</h1>
      <StatusPageForm monitors={monitors} initial={{ title: "", slug: "", description: "", monitorIds: monitors.map((m) => m.id) }} />
    </>
  );
}
