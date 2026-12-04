import { sql } from "@/lib/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [row] = await sql<{ logo: Buffer | null; logoMime: string | null }[]>`
    select logo, logo_mime from status_pages where id = ${Number((await params).id)}`;
  if (!row?.logo || !row.logoMime) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(row.logo), {
    headers: {
      "content-type": row.logoMime,
      "cache-control": "public, max-age=86400, immutable",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'",
    },
  });
}
