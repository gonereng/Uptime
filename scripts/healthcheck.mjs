// Container health checks. Usage: node scripts/healthcheck.mjs app|worker
import postgres from "postgres";

const mode = process.argv[2] ?? "app";

if (mode === "app") {
  // healthy when the app answers and reaches the database (a stopped worker is reported, not failed)
  const res = await fetch(`http://127.0.0.1:${process.env.PORT ?? 3000}/api/health`, { signal: AbortSignal.timeout(4000) }).catch(() => null);
  const body = res ? await res.json().catch(() => ({})) : {};
  process.exit(body.db === true ? 0 : 1);
} else {
  // the worker writes a heartbeat to system_state every 10 seconds
  const sql = postgres(process.env.DATABASE_URL, { max: 1, connect_timeout: 4 });
  try {
    const [row] = await sql`select extract(epoch from now() - updated_at)::int as age from system_state where key = 'worker'`;
    process.exit(row && row.age < 60 ? 0 : 1);
  } catch {
    process.exit(1);
  } finally {
    await sql.end({ timeout: 1 }).catch(() => {});
  }
}
