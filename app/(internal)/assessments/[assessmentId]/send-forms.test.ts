import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sendAssessmentAction: vi.fn(),
  generateLinkAction: vi.fn(),
  sendToCustomEmailAction: vi.fn(),
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useActionState: (action: (state: unknown, payload: unknown) => unknown) => [
      undefined,
      (payload: unknown) => action(undefined, payload),
      false,
    ],
    useState: () => ["", vi.fn()],
    startTransition: (callback: () => void) => {
      callback();
    },
  };
});
vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));
vi.mock("@/hooks/use-action-feedback", () => ({
  useActionFeedback: vi.fn(),
}));
vi.mock("@/lib/actions/assessments", () => ({
  sendAssessmentAction: mocks.sendAssessmentAction,
  generateLinkAction: mocks.generateLinkAction,
  sendToCustomEmailAction: mocks.sendToCustomEmailAction,
}));

import { SendForms } from "./send-forms";

function collectElements(
  node: ReactNode,
  predicate: (element: ReactElement) => boolean,
  results: ReactElement[] = [],
): ReactElement[] {
  if (Array.isArray(node)) {
    for (const child of node) {
      collectElements(child, predicate, results);
    }
    return results;
  }
  if (!isValidElement(node)) {
    return results;
  }
  if (predicate(node)) {
    results.push(node);
  }
  const children = (node.props as { children?: ReactNode }).children;
  if (children !== undefined) {
    collectElements(children, predicate, results);
  }
  return results;
}

describe("SendForms custom-email preserved input", () => {
  beforeEach(() => {
    for (const action of Object.values(mocks)) {
      action.mockReset();
    }
  });

  it("submits the uncontrolled custom-email form through onSubmit", () => {
    const tree = SendForms({ assessmentId: "assessment-1", canEdit: true });
    const forms = collectElements(tree, (element) => element.type === "form");
    expect(forms).toHaveLength(3);

    const customForm = forms.find(
      (form) =>
        collectElements(
          (form.props as { children?: ReactNode }).children,
          (element) =>
            (element.props as { name?: string }).name === "customEmail",
        ).length > 0,
    );
    expect(customForm).toBeDefined();
    const customFormProps = customForm?.props as {
      action?: unknown;
      onSubmit?: (event: {
        preventDefault: () => void;
        currentTarget: undefined;
      }) => void;
      children?: ReactNode;
    };
    expect(customFormProps?.action).toBeUndefined();
    expect(customFormProps?.onSubmit).toBeTypeOf("function");

    const [customInput] = collectElements(
      customFormProps?.children,
      (element) => (element.props as { name?: string }).name === "customEmail",
    );
    const customInputProps = customInput?.props as {
      name?: string;
      type?: string;
      value?: unknown;
    };
    expect(customInputProps).toMatchObject({
      name: "customEmail",
      type: "email",
    });
    expect(customInputProps.value).toBeUndefined();

    const preventDefault = vi.fn();
    customFormProps?.onSubmit?.({
      preventDefault,
      currentTarget: undefined,
    });
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(mocks.sendToCustomEmailAction).toHaveBeenCalledWith(
      expect.any(FormData),
    );
  });
});
