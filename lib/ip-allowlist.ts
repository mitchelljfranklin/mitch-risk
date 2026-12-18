type ParsedIp = {
  family: 4 | 6;
  value: bigint;
};

function parseIpv4(raw: string): bigint | null {
  const parts = raw.split(".");
  if (parts.length !== 4) return null;
  let value = BigInt(0);
  for (const part of parts) {
    if (!/^(0|[1-9]\d{0,2})$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = (value << BigInt(8)) + BigInt(octet);
  }
  return value;
}

function parseIpv6(raw: string): bigint | null {
  let address = raw.toLowerCase();
  if (address.length === 0 || address.includes("%")) return null;
  if (!address.includes(":")) return null;

  const lastColonIndex = address.lastIndexOf(":");
  const lastSegment = address.slice(lastColonIndex + 1);
  if (lastSegment.includes(".")) {
    const ipv4Value = parseIpv4(lastSegment);
    if (ipv4Value === null) return null;
    const high = (ipv4Value >> BigInt(16)) & BigInt(0xffff);
    const low = ipv4Value & BigInt(0xffff);
    address = `${address.slice(0, lastColonIndex + 1)}${high.toString(16)}:${low.toString(16)}`;
  }

  const doubleColonIndex = address.indexOf("::");
  if (
    doubleColonIndex !== -1 &&
    address.indexOf("::", doubleColonIndex + 2) !== -1
  ) {
    return null;
  }

  let groups: string[];
  if (doubleColonIndex !== -1) {
    const leftPart = address.slice(0, doubleColonIndex);
    const rightPart = address.slice(doubleColonIndex + 2);
    const left = leftPart === "" ? [] : leftPart.split(":");
    const right = rightPart === "" ? [] : rightPart.split(":");
    if (left.includes("") || right.includes("")) return null;
    const missing = 8 - left.length - right.length;
    if (missing < 1) return null;
    groups = [...left, ...Array<string>(missing).fill("0"), ...right];
  } else {
    groups = address.split(":");
    if (groups.length !== 8 || groups.includes("")) return null;
  }

  let value = BigInt(0);
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
    value = (value << BigInt(16)) + BigInt(parseInt(group, 16));
  }
  return value;
}

function parseIp(raw: string): ParsedIp | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.includes(":")) {
    const value = parseIpv6(trimmed);
    return value === null ? null : { family: 6, value };
  }
  const value = parseIpv4(trimmed);
  return value === null ? null : { family: 4, value };
}

export function parseAllowedIps(allowedIps: string): string[] {
  return allowedIps
    .split(/[\s,]+/)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

export function isValidIpOrCidr(entry: string): boolean {
  const trimmed = entry.trim();
  if (trimmed.length === 0) return false;
  const slashIndex = trimmed.indexOf("/");
  if (slashIndex === -1) {
    return parseIp(trimmed) !== null;
  }
  if (trimmed.indexOf("/", slashIndex + 1) !== -1) return false;
  const address = parseIp(trimmed.slice(0, slashIndex));
  if (!address) return false;
  const bitsText = trimmed.slice(slashIndex + 1);
  if (!/^(0|[1-9]\d*)$/.test(bitsText)) return false;
  const bits = Number(bitsText);
  const maxBits = address.family === 4 ? 32 : 128;
  return Number.isSafeInteger(bits) && bits >= 0 && bits <= maxBits;
}

export function isIpAllowed(allowedIps: string, clientIp: string): boolean {
  const allowed = parseAllowedIps(allowedIps);
  if (allowed.length === 0) return true;
  const client = parseIp(clientIp);
  if (!client) return false;

  for (const entry of allowed) {
    const slashIndex = entry.indexOf("/");
    if (slashIndex === -1) {
      const candidate = parseIp(entry);
      if (
        candidate &&
        candidate.family === client.family &&
        candidate.value === client.value
      ) {
        return true;
      }
      continue;
    }

    const network = parseIp(entry.slice(0, slashIndex));
    if (!network || network.family !== client.family) continue;
    const bitsText = entry.slice(slashIndex + 1);
    if (!/^(0|[1-9]\d*)$/.test(bitsText)) continue;
    const bits = Number(bitsText);
    const totalBits = network.family === 4 ? 32 : 128;
    if (!Number.isSafeInteger(bits) || bits < 0 || bits > totalBits) continue;
    const shift = BigInt(totalBits - bits);
    const mask =
      bits === 0
        ? BigInt(0)
        : ((BigInt(1) << BigInt(bits)) - BigInt(1)) << shift;
    if ((client.value & mask) === (network.value & mask)) return true;
  }

  return false;
}
