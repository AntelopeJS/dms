import { BlockList, isIP } from "node:net";

type Subnet = readonly [network: string, prefix: number];

/** The IPv4 special-purpose blocks of RFC 6890 and the ranges reserved after it. */
const IPV4_BLOCKED: readonly Subnet[] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

/**
 * Only global unicast `2000::/3` may pass, so everything outside it is blocked
 * (the unspecified and loopback addresses, IPv4-mapped and NAT64 addresses,
 * unique local, link-local, site-local and multicast), then the special-purpose
 * blocks inside it.
 */
const IPV6_BLOCKED: readonly Subnet[] = [
  ["::", 3],
  ["4000::", 2],
  ["8000::", 1],
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
];

function blockListOf(subnets: readonly Subnet[], family: "ipv4" | "ipv6") {
  const list = new BlockList();
  for (const [network, prefix] of subnets)
    list.addSubnet(network, prefix, family);
  return list;
}

/**
 * One list per family: a `BlockList` matches an address of the other family
 * through its mapped form, so a shared list would block or pass by accident.
 */
const IPV4_BLOCK_LIST = blockListOf(IPV4_BLOCKED, "ipv4");
const IPV6_BLOCK_LIST = blockListOf(IPV6_BLOCKED, "ipv6");
const IPV4_LOOPBACK = blockListOf([["127.0.0.0", 8]], "ipv4");
const IPV6_LOOPBACK = blockListOf([["::1", 128]], "ipv6");

/**
 * Whether `address` is a global unicast address a server may fetch from
 * (CIMD §10.7): an IP literal outside every special-use range. Anything that
 * is not an IP literal is refused.
 */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !IPV4_BLOCK_LIST.check(address, "ipv4");
  if (family === 6) return !IPV6_BLOCK_LIST.check(address, "ipv6");
  return false;
}

/** Whether `address` is `127.0.0.0/8` or `::1`. */
export function isLoopbackAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return IPV4_LOOPBACK.check(address, "ipv4");
  if (family === 6) return IPV6_LOOPBACK.check(address, "ipv6");
  return false;
}
