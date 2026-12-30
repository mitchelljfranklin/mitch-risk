import { describe, expect, it } from "vitest";

import { getKeyboardNavigationStepValue } from "@/lib/stepper-navigation";

const steps = [
  { value: "one", disabled: false },
  { value: "two", disabled: true },
  { value: "three", disabled: false },
  { value: "four", disabled: false },
];

describe("getKeyboardNavigationStepValue", () => {
  it("supports Home and End across disabled steps", () => {
    expect(
      getKeyboardNavigationStepValue({
        key: "Home",
        orientation: "horizontal",
        direction: "ltr",
        steps,
        value: "four",
      }),
    ).toBe("one");
    expect(
      getKeyboardNavigationStepValue({
        key: "End",
        orientation: "horizontal",
        direction: "ltr",
        steps,
        value: "one",
      }),
    ).toBe("four");
  });

  it("moves forward with ArrowRight and backward with ArrowLeft in LTR", () => {
    expect(
      getKeyboardNavigationStepValue({
        key: "ArrowRight",
        orientation: "horizontal",
        direction: "ltr",
        steps,
        value: "one",
      }),
    ).toBe("three");
    expect(
      getKeyboardNavigationStepValue({
        key: "ArrowLeft",
        orientation: "horizontal",
        direction: "ltr",
        steps,
        value: "three",
      }),
    ).toBe("one");
  });

  it("reverses horizontal arrows in RTL", () => {
    expect(
      getKeyboardNavigationStepValue({
        key: "ArrowLeft",
        orientation: "horizontal",
        direction: "rtl",
        steps,
        value: "one",
      }),
    ).toBe("three");
    expect(
      getKeyboardNavigationStepValue({
        key: "ArrowRight",
        orientation: "horizontal",
        direction: "rtl",
        steps,
        value: "three",
      }),
    ).toBe("one");
  });

  it("uses vertical arrow keys regardless of direction", () => {
    expect(
      getKeyboardNavigationStepValue({
        key: "ArrowDown",
        orientation: "vertical",
        direction: "rtl",
        steps,
        value: "one",
      }),
    ).toBe("three");
    expect(
      getKeyboardNavigationStepValue({
        key: "ArrowUp",
        orientation: "vertical",
        direction: "rtl",
        steps,
        value: "three",
      }),
    ).toBe("one");
  });

  it("ignores unrelated keys and disabled current values", () => {
    expect(
      getKeyboardNavigationStepValue({
        key: "Escape",
        orientation: "horizontal",
        direction: "ltr",
        steps,
        value: "one",
      }),
    ).toBeUndefined();
    expect(
      getKeyboardNavigationStepValue({
        key: "ArrowRight",
        orientation: "horizontal",
        direction: "ltr",
        steps,
        value: "two",
      }),
    ).toBeUndefined();
  });
});
