import { beforeEach, describe, expect, it, vi } from "vitest";

const lookupMock = vi.hoisted(() => vi.fn());

vi.mock("node:dns/promises", () => ({
  lookup: lookupMock,
}));

import { validateOidcIssuerWithDns } from "@/lib/sso-policy";

beforeEach(() => {
  lookupMock.mockReset();
});

describe("validateOidcIssuerWithDns", () => {
  it("accepts a hostname whose resolved addresses are public", async () => {
    lookupMock.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
    await expect(
      validateOidcIssuerWithDns("https://example.com/realms/main"),
    ).resolves.toBe(true);
    expect(lookupMock).toHaveBeenCalledTimes(1);
  });

  it("rejects a hostname that resolves to a private address", async () => {
    lookupMock.mockResolvedValue([{ address: "10.0.0.5", family: 4 }]);
    await expect(
      validateOidcIssuerWithDns("https://example.com/realms/main"),
    ).resolves.toBe(false);
  });

  it("rejects a hostname with any private address in its resolution set", async () => {
    lookupMock.mockResolvedValue([
      { address: "8.8.8.8", family: 4 },
      { address: "192.168.1.10", family: 4 },
    ]);
    await expect(
      validateOidcIssuerWithDns("https://example.com/realms/main"),
    ).resolves.toBe(false);
  });

  it("rejects a hostname that cannot be resolved", async () => {
    lookupMock.mockRejectedValue(new Error("ENOTFOUND"));
    await expect(
      validateOidcIssuerWithDns("https://example.com/realms/main"),
    ).resolves.toBe(false);
  });

  it("rejects invalid URLs before resolving them", async () => {
    await expect(
      validateOidcIssuerWithDns("http://example.com/realms/main"),
    ).resolves.toBe(false);
    await expect(
      validateOidcIssuerWithDns("https://localhost/realms/main"),
    ).resolves.toBe(false);
    expect(lookupMock).not.toHaveBeenCalled();
  });

  it("accepts a literal public IP address without resolving it", async () => {
    await expect(
      validateOidcIssuerWithDns("https://8.8.8.8/oidc"),
    ).resolves.toBe(true);
    expect(lookupMock).not.toHaveBeenCalled();
  });
});
