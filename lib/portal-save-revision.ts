// Matches PostgreSQL INTEGER (INT4) max used by assessments.saveRevision.
export const MAX_PORTAL_SAVE_REVISION = 2_147_483_647;

export function isValidPortalSaveRevision(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0 &&
    value <= MAX_PORTAL_SAVE_REVISION
  );
}

export type PortalSaveRevisionTracker = {
  nextRevision: () => number | null;
  markStale: (attemptedRevision: number) => void;
  syncFromServer: (serverRevision: number) => void;
  isConflicted: () => boolean;
};

export function createPortalSaveRevisionTracker(
  initialRevision: number,
): PortalSaveRevisionTracker {
  let revision = initialRevision;
  let conflicted = false;

  return {
    nextRevision: () => {
      if (conflicted) {
        return null;
      }
      revision += 1;
      return revision;
    },
    markStale: (attemptedRevision: number) => {
      conflicted = true;
      if (attemptedRevision === revision) {
        revision = attemptedRevision - 1;
      }
    },
    syncFromServer: (serverRevision: number) => {
      if (serverRevision > revision) {
        revision = serverRevision;
      }
    },
    isConflicted: () => conflicted,
  };
}
