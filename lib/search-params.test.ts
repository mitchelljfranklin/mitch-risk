import { describe, expect, it } from "vitest";

import { coerceSearchParams, firstSearchParam } from "@/lib/search-params";

describe("search parameter coercion", () => {
  it("uses the first value for repeated query parameters", () => {
    expect(firstSearchParam(["first", "second"])).toBe("first");
    expect(firstSearchParam("single")).toBe("single");
    expect(firstSearchParam(undefined)).toBeUndefined();
    expect(
      coerceSearchParams({
        query: ["first", "second"],
        page: "2",
        empty: undefined,
      }),
    ).toEqual({ query: "first", page: "2" });
  });
});
