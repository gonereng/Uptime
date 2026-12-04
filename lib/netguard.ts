import dns from "node:dns";
import net from "node:net";

// Customers must not be able to probe the VPS itself or its private network
// (database, Docker network, cloud metadata) through monitors or webhooks.
const blockList = new net.BlockList();
for (const [addr, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  blockList.addSubnet(addr, prefix, "ipv4");
}
for (const [addr, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  blockList.addSubnet(addr, prefix, "ipv6");
}

function allowPrivate() {
  return process.env.ALLOW_PRIVATE_TARGETS === "true";
}

export function isBlockedAddress(address: string): boolean {
  if (allowPrivate()) return false;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return blockList.check(mapped[1], "ipv4");
  const family = net.isIP(address);
  if (family === 0) return true;
  return blockList.check(address, family === 6 ? "ipv6" : "ipv4");
}

export class BlockedTargetError extends Error {}

/** Resolves a hostname and verifies none of its addresses are private. Returns the first address. */
export async function resolvePublic(hostname: string): Promise<{ address: string; family: number }> {
  const host = hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host)) {
    if (isBlockedAddress(host)) throw new BlockedTargetError(`Target address ${host} is not allowed`);
    return { address: host, family: net.isIP(host) };
  }
  const addresses = await dns.promises.lookup(host, { all: true });
  if (addresses.length === 0) throw new Error(`Could not resolve ${host}`);
  for (const a of addresses) {
    if (isBlockedAddress(a.address)) throw new BlockedTargetError(`Target ${host} resolves to a private address`);
  }
  return addresses[0];
}

/** dns.lookup replacement for http(s).request that rejects private addresses (protects against DNS rebinding). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function guardedLookup(hostname: string, options: any, callback: any) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  dns.lookup(hostname, options, (err: NodeJS.ErrnoException | null, address: any, family?: number) => {
    if (err) return callback(err, address, family);
    const list: { address: string }[] = Array.isArray(address) ? address : [{ address }];
    for (const a of list) {
      if (isBlockedAddress(a.address)) {
        return callback(new BlockedTargetError(`Target ${hostname} resolves to a private address`), address, family);
      }
    }
    callback(null, address, family);
  });
}
