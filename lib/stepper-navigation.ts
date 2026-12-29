export type StepperNavigationOrientation = "horizontal" | "vertical";
export type StepperNavigationDirection = "ltr" | "rtl";

type StepperNavigationStep<TValue extends string> = {
  value: TValue;
  disabled: boolean;
};

export function getKeyboardNavigationStepValue<TValue extends string>({
  key,
  orientation,
  direction,
  steps,
  value,
}: {
  key: string;
  orientation: StepperNavigationOrientation;
  direction: StepperNavigationDirection;
  steps: readonly StepperNavigationStep<TValue>[];
  value: TValue;
}): TValue | undefined {
  const enabledSteps = steps.filter((step) => !step.disabled);
  const currentIndex = enabledSteps.findIndex((step) => step.value === value);

  if (currentIndex < 0) {
    return undefined;
  }

  if (key === "Home") {
    return enabledSteps.at(0)?.value;
  }

  if (key === "End") {
    return enabledSteps.at(-1)?.value;
  }

  const nextKey =
    orientation === "vertical"
      ? "ArrowDown"
      : direction === "rtl"
        ? "ArrowLeft"
        : "ArrowRight";
  const previousKey =
    orientation === "vertical"
      ? "ArrowUp"
      : direction === "rtl"
        ? "ArrowRight"
        : "ArrowLeft";

  if (key === nextKey) {
    return enabledSteps[Math.min(currentIndex + 1, enabledSteps.length - 1)]
      ?.value;
  }

  if (key === previousKey) {
    return enabledSteps[Math.max(currentIndex - 1, 0)]?.value;
  }

  return undefined;
}
