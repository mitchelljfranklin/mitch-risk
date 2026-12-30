import { describe, expect, it } from "vitest";

import {
  buildBreakGlassUrl,
  buildResetPasswordUrl,
  readTokenFromFragment,
} from "@/lib/auth-token-fragment";

describe("auth token fragment helpers", () => {
  it("builds reset and break-glass URLs with tokens in the fragment", () => {
    expect(
      buildResetPasswordUrl("https://risk.example.test", "id.secret"),
    ).toBe("https://risk.example.test/reset-password#token=id.secret");
    expect(
      buildResetPasswordUrl("https://risk.example.test/", "id.secret"),
    ).toBe("https://risk.example.test/reset-password#token=id.secret");
    expect(buildBreakGlassUrl("https://risk.example.test", "abc123")).toBe(
      "https://risk.example.test/login#breakGlass=abc123",
    );
    expect(buildBreakGlassUrl("https://risk.example.test/", "abc123")).toBe(
      "https://risk.example.test/login#breakGlass=abc123",
    );
  });

  it("reads and decodes a named token from a URL fragment", () => {
    expect(readTokenFromFragment("#token=id.secret", "token")).toBe(
      "id.secret",
    );
    expect(
      readTokenFromFragment(
        "#breakGlass=token%2Bvalue&other=ignored",
        "breakGlass",
      ),
    ).toBe("token+value");
    expect(readTokenFromFragment("token=without-hash", "token")).toBe(
      "without-hash",
    );
    expect(readTokenFromFragment("#other=value", "token")).toBe("");
    expect(readTokenFromFragment("", "token")).toBe("");
  });
});
