import postgres from "postgres";

const globalForDb = globalThis as unknown as { __sql?: postgres.Sql };

export const sql: postgres.Sql =
  globalForDb.__sql ??
  postgres(process.env.DATABASE_URL ?? "postgres://uptime:uptime@localhost:5432/uptime", {
    max: Number(process.env.DB_POOL_SIZE ?? 10),
    transform: postgres.camel,
    connection: { TimeZone: process.env.APP_TIMEZONE ?? "Europe/Berlin" },
    onnotice: () => {},
  });

if (process.env.NODE_ENV !== "production") globalForDb.__sql = sql;
