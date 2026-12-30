import { describe, expect, it } from "vitest";

import {
  createPortalSaveRevisionTracker,
  isValidPortalSaveRevision,
  MAX_PORTAL_SAVE_REVISION,
} from "@/lib/portal-save-revision";

describe("isValidPortalSaveRevision", () => {
  it("accepts positive integers up to the PostgreSQL INT4 max", () => {
    expect(isValidPortalSaveRevision(1)).toBe(true);
    expect(isValidPortalSaveRevision(MAX_PORTAL_SAVE_REVISION)).toBe(true);
  });

  it("rejects non-integers, non-positive values, and overflows", () => {
    for (const value of [
      undefined,
      null,
      "1",
      0,
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      MAX_PORTAL_SAVE_REVISION + 1,
      Number.MAX_SAFE_INTEGER,
    ]) {
      expect(isValidPortalSaveRevision(value)).toBe(false);
    }
  });
});

describe("createPortalSaveRevisionTracker", () => {
  it("issues increasing revisions and syncs upward from the server", () => {
    const tracker = createPortalSaveRevisionTracker(2);
    expect(tracker.nextRevision()).toBe(3);
    expect(tracker.nextRevision()).toBe(4);
    tracker.syncFromServer(7);
    expect(tracker.nextRevision()).toBe(8);
    tracker.syncFromServer(5);
    expect(tracker.nextRevision()).toBe(9);
  });

  it("stops issuing revisions after a stale conflict and does not advance", () => {
    const tracker = createPortalSaveRevisionTracker(5);
    const attempted = tracker.nextRevision();
    expect(attempted).toBe(6);
    tracker.markStale(attempted!);
    expect(tracker.isConflicted()).toBe(true);
    expect(tracker.nextRevision()).toBeNull();
    tracker.syncFromServer(10);
    expect(tracker.nextRevision()).toBeNull();
  });
});
