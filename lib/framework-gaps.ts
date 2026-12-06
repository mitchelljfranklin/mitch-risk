export type FrameworkGapInput = {
  id: string;
  name: string;
  version: string;
};

export type ControlGapInput = {
  id: string;
  frameworkId: string;
  code: string;
  title: string;
  domain: string;
};

export type FrameworkGap = {
  frameworkId: string;
  frameworkName: string;
  frameworkVersion: string;
  total: number;
  mapped: number;
  unmapped: ControlGapInput[];
};

export function computeFrameworkGaps(
  frameworks: readonly FrameworkGapInput[],
  controls: readonly ControlGapInput[],
  mappedControlIds: ReadonlySet<string>,
): FrameworkGap[] {
  const controlsByFramework = new Map<string, ControlGapInput[]>();
  for (const control of controls) {
    const frameworkControls =
      controlsByFramework.get(control.frameworkId) ?? [];
    frameworkControls.push(control);
    controlsByFramework.set(control.frameworkId, frameworkControls);
  }

  return frameworks.map((framework) => {
    const frameworkControls = controlsByFramework.get(framework.id) ?? [];
    const unmapped = frameworkControls.filter(
      (control) => !mappedControlIds.has(control.id),
    );
    return {
      frameworkId: framework.id,
      frameworkName: framework.name,
      frameworkVersion: framework.version,
      total: frameworkControls.length,
      mapped: frameworkControls.length - unmapped.length,
      unmapped,
    };
  });
}
