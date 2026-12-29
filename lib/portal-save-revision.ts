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
