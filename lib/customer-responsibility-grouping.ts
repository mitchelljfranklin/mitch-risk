export type GroupableResponsibilityAction = {
  certificationId: string | null;
  certificationName: string | null;
  frameworkName: string;
};

export type ResponsibilityActionGroup<
  TAction extends GroupableResponsibilityAction,
> = {
  key: string;
  certificationId: string | null;
  certificationName: string;
  actions: TAction[];
};

export function groupResponsibilityActions<
  TAction extends GroupableResponsibilityAction,
>(actions: readonly TAction[]): ResponsibilityActionGroup<TAction>[] {
  const groups = new Map<string, ResponsibilityActionGroup<TAction>>();
  for (const action of actions) {
    const key = action.certificationId
      ? `certification:${action.certificationId}`
      : `framework:${action.frameworkName}`;
    const existing = groups.get(key);
    if (existing) {
      existing.actions.push(action);
      continue;
    }
    groups.set(key, {
      key,
      certificationId: action.certificationId,
      certificationName:
        action.certificationId !== null
          ? (action.certificationName ?? action.frameworkName)
          : action.frameworkName,
      actions: [action],
    });
  }
  return [...groups.values()];
}
