import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [worker] = await sql<{ updatedAt: Date }[]>`select updated_at from system_state where key = 'worker'`;
    const workerOk = !!worker && Date.now() - worker.updatedAt.getTime() < 60_000;
    return Response.json({ ok: workerOk, db: true, worker: workerOk }, { status: workerOk ? 200 : 503 });
  } catch {
    return Response.json({ ok: false, db: false }, { status: 503 });
  }
}
