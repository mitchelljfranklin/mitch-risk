import { describe, expect, it } from "vitest";

import {
  pendingSnapshotMatchesRequest,
  resultPageOf,
  serialiseTableFilters,
  type ServerTableSnapshot,
} from "@/lib/server-table";

describe("resultPageOf", () => {
  it("reads the numeric page field", () => {
    expect(resultPageOf({ page: 3, rows: [] })).toBe(3);
    expect(resultPageOf({ page: "3" })).toBeUndefined();
    expect(resultPageOf({ rows: [] })).toBeUndefined();
    expect(resultPageOf(null)).toBeUndefined();
  });
});

describe("pendingSnapshotMatchesRequest", () => {
  const filters = { status: "OPEN", sort: "priority" };
  const snapshot: ServerTableSnapshot<typeof filters, { page: number }> = {
    result: { page: 2 },
    filters,
    filtersKey: serialiseTableFilters(filters),
  };

  it("requires a pending snapshot with matching filters and page", () => {
    expect(pendingSnapshotMatchesRequest(snapshot, filters, 2)).toBe(true);
    expect(pendingSnapshotMatchesRequest(snapshot, filters, 1)).toBe(false);
    expect(
      pendingSnapshotMatchesRequest(
        snapshot,
        { ...filters, status: "REMEDIATED" },
        2,
      ),
    ).toBe(false);
    expect(pendingSnapshotMatchesRequest(null, filters, 2)).toBe(false);
  });

  it("matches when the snapshot result has no page field", () => {
    const withoutPage: ServerTableSnapshot<typeof filters, { rows: string[] }> =
      {
        result: { rows: [] },
        filters,
        filtersKey: serialiseTableFilters(filters),
      };
    expect(pendingSnapshotMatchesRequest(withoutPage, filters, 7)).toBe(true);
  });
});
