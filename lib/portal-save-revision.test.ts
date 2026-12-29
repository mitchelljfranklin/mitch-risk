import { describe, expect, it } from "vitest";

import { createPortalSaveRevisionTracker } from "@/lib/portal-save-revision";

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
