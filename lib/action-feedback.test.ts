import { describe, expect, it } from "vitest";

import { shouldRefreshActionFeedback } from "@/lib/action-feedback";

describe("shouldRefreshActionFeedback", () => {
  it("does not refresh for empty or ordinary error states", () => {
    expect(shouldRefreshActionFeedback(undefined)).toBe(false);
    expect(
      shouldRefreshActionFeedback({
        ok: false,
        message: "errors.invalidInput",
      }),
    ).toBe(false);
  });

  it("refreshes on success and flagged partial-success states", () => {
    expect(shouldRefreshActionFeedback({ ok: true })).toBe(true);
    expect(
      shouldRefreshActionFeedback({
        ok: false,
        message: "errors.rescoreFailed",
        refresh: true,
      }),
    ).toBe(true);
  });
});
