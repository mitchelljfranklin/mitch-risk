import { describe, expect, it } from "vitest";

import {
  ADMIN_AVATAR_TONES,
  avatarToneForName,
  initialsFor,
} from "@/lib/admin-avatar";

describe("initialsFor", () => {
  it("uses first and last name initials", () => {
    expect(initialsFor("Jane Doe")).toBe("JD");
    expect(initialsFor("Mary Jane Watson")).toBe("MW");
  });

  it("handles single names, whitespace and empty input", () => {
    expect(initialsFor("alex")).toBe("AL");
    expect(initialsFor("  ")).toBe("?");
    expect(initialsFor(" single ")).toBe("SI");
  });
});

describe("avatarToneForName", () => {
  it("is deterministic and selects from the provided tones", () => {
    for (const name of ["Jane Doe", "Admin", "Reviewer", "Custom Role"]) {
      const tone = avatarToneForName(name);
      expect(ADMIN_AVATAR_TONES).toContain(tone);
      expect(avatarToneForName(name)).toBe(tone);
    }
  });

  it("hashes by code point and handles empty tone lists", () => {
    expect(avatarToneForName("A", ["zero", "one"])).toBe("one");
    expect(avatarToneForName("B", ["zero", "one"])).toBe("zero");
    expect(avatarToneForName("A", [])).toBe("");
  });
});
