import { describe, expect, it } from "vitest";

import {
  isIpAllowed,
  isValidIpOrCidr,
  parseAllowedIps,
} from "@/lib/ip-allowlist";

describe("parseAllowedIps", () => {
  it("splits comma, newline, and whitespace separated entries", () => {
    expect(parseAllowedIps("192.168.1.1, 10.0.0.0/8\n2001:db8::1")).toEqual([
      "192.168.1.1",
      "10.0.0.0/8",
      "2001:db8::1",
    ]);
  });
});

describe("isValidIpOrCidr", () => {
  it("accepts valid IPv4, IPv6, and CIDR entries", () => {
    expect(isValidIpOrCidr("192.168.1.1")).toBe(true);
    expect(isValidIpOrCidr("10.0.0.0/8")).toBe(true);
    expect(isValidIpOrCidr("2001:db8::1")).toBe(true);
    expect(isValidIpOrCidr("2001:db8::/32")).toBe(true);
    expect(isValidIpOrCidr("::ffff:192.168.1.1")).toBe(true);
  });

  it("rejects malformed addresses and CIDR prefixes", () => {
    expect(isValidIpOrCidr("256.1.1.1")).toBe(false);
    expect(isValidIpOrCidr("192.168.1")).toBe(false);
    expect(isValidIpOrCidr("192.168.1.1/33")).toBe(false);
    expect(isValidIpOrCidr("2001:db8::1/129")).toBe(false);
    expect(isValidIpOrCidr("2001::db8::1")).toBe(false);
    expect(isValidIpOrCidr("example.com")).toBe(false);
    expect(isValidIpOrCidr("")).toBe(false);
  });
});

describe("isIpAllowed", () => {
  it("supports comma-separated entries", () => {
    expect(isIpAllowed("192.168.1.1, 10.0.0.1", "10.0.0.1")).toBe(true);
    expect(isIpAllowed("192.168.1.1, 10.0.0.1", "10.0.0.2")).toBe(false);
  });

  it("normalizes equivalent IPv6 representations", () => {
    expect(isIpAllowed("2001:db8::1", "2001:0db8:0:0:0:0:0:0001")).toBe(true);
    expect(isIpAllowed("2001:DB8::1", "2001:db8::1")).toBe(true);
    expect(isIpAllowed("2001:db8::/32", "2001:0db8:abcd::1")).toBe(true);
  });

  it("normalizes embedded IPv4 IPv6 addresses", () => {
    expect(isIpAllowed("::ffff:192.168.1.1", "::ffff:c0a8:101")).toBe(true);
    expect(isIpAllowed("::ffff:192.168.1.1", "::ffff:192.168.1.2")).toBe(false);
  });

  it("rejects invalid client addresses when an allowlist is configured", () => {
    expect(isIpAllowed("192.168.1.1", "not-an-ip")).toBe(false);
  });
});
