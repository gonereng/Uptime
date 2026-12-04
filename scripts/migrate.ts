import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { sql } from "../lib/db";

const dir = path.join(import.meta.dirname, "..", "migrations");

await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
const applied = new Set((await sql<{ name: string }[]>`select name from schema_migrations`).map((r) => r.name));

for (const file of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
  if (applied.has(file)) continue;
  const content = await readFile(path.join(dir, file), "utf8");
  await sql.begin(async (tx) => {
    await tx.unsafe(content);
    await tx`insert into schema_migrations (name) values (${file})`;
  });
  console.log(`applied ${file}`);
}
console.log("migrations up to date");
await sql.end();
