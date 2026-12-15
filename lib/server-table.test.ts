import { describe, expect, it } from "vitest";

import {
  resolveRefreshFailure,
  resolveRefreshSuccess,
  resultPageOf,
  serialiseTableFilters,
  type ServerTablePendingSnapshot,
} from "@/lib/server-table";

const filters = { status: "OPEN", sort: "priority" };

function pendingSnapshot(
  requestId: number,
  resultFilters = filters,
): ServerTablePendingSnapshot<
  typeof filters,
  { page: number; rows: string[] }
> {
  return {
    requestId,
    result: { page: 2, rows: ["server-row"] },
    filters: resultFilters,
    filtersKey: serialiseTableFilters(resultFilters),
  };
}

describe("resultPageOf", () => {
  it("reads the numeric page field", () => {
    expect(resultPageOf({ page: 3, rows: [] })).toBe(3);
    expect(resultPageOf({ page: "3" })).toBeUndefined();
    expect(resultPageOf({ rows: [] })).toBeUndefined();
    expect(resultPageOf(null)).toBeUndefined();
  });
});

describe("resolveRefreshSuccess", () => {
  it("adopts a pending server snapshot captured during the same request even when it differs", () => {
    const pending = pendingSnapshot(4, {
      status: "REMEDIATED",
      sort: "priority",
    });

    const outcome = resolveRefreshSuccess(
      pending,
      4,
      { page: 1, rows: ["request-row"] },
      1,
    );

    expect(outcome).toEqual({
      kind: "server-snapshot",
      snapshot: pending,
    });
  });

  it("discards a pending snapshot from an older request in favor of the newer result", () => {
    const pending = pendingSnapshot(3);

    const outcome = resolveRefreshSuccess(
      pending,
      4,
      { page: 1, rows: ["request-row"] },
      1,
    );

    expect(outcome).toEqual({
      kind: "result",
      result: { page: 1, rows: ["request-row"] },
      page: 1,
    });
  });

  it("reports the server-clamped page instead of the requested page", () => {
    const outcome = resolveRefreshSuccess(
      null,
      1,
      { page: 3, rows: ["clamped-row"] },
      999,
    );

    expect(outcome).toEqual({
      kind: "result",
      result: { page: 3, rows: ["clamped-row"] },
      page: 3,
    });
  });

  it("falls back to the requested page when the result has no numeric page", () => {
    const outcome = resolveRefreshSuccess(null, 1, { rows: ["row"] }, 5);

    expect(outcome).toEqual({
      kind: "result",
      result: { rows: ["row"] },
      page: 5,
    });
  });
});

describe("resolveRefreshFailure", () => {
  it("adopts a pending server snapshot and suppresses the rejected request error", () => {
    const pending = pendingSnapshot(2);
    const failure = new Error("stale request failed");

    const outcome = resolveRefreshFailure(pending, failure);

    expect(outcome).toEqual({
      kind: "server-snapshot",
      snapshot: pending,
      error: null,
    });
  });

  it("returns a rollback outcome with the error when no server snapshot is pending", () => {
    const failure = new Error("request failed");

    const outcome = resolveRefreshFailure(null, failure);

    expect(outcome).toEqual({
      kind: "rollback",
      error: failure,
    });
  });
});
