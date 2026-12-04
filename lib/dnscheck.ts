import dns from "node:dns";

async function addresses(host: string): Promise<string[]> {
  const [v4, v6] = await Promise.all([
    dns.promises.resolve4(host).catch(() => [] as string[]),
    dns.promises.resolve6(host).catch(() => [] as string[]),
  ]);
  return [...v4, ...v6];
}

/** Whether a custom domain points to the same server as the app (via CNAME or A/AAAA records). */
export async function domainPointsToUs(domain: string, appHost: string): Promise<boolean> {
  const [theirs, ours] = await Promise.all([addresses(domain), addresses(appHost)]);
  if (process.env.SERVER_IPS) ours.push(...process.env.SERVER_IPS.split(",").map((s) => s.trim()));
  return theirs.length > 0 && theirs.some((a) => ours.includes(a));
}
