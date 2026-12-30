import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  state: undefined as
    { ok: boolean; message: string; field?: string } | undefined,
  refIndex: 0,
  refs: [] as { current: { value: string } | null }[],
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useActionState: () => [mocks.state, vi.fn(), false],
    useEffect: (effect: () => void) => {
      effect();
    },
    useRef: () => {
      const ref = mocks.refs[mocks.refIndex] ?? { current: null };
      mocks.refIndex += 1;
      return ref;
    },
  };
});

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));
vi.mock("@/hooks/use-action-feedback", () => ({
  useActionFeedback: vi.fn(),
}));
vi.mock("@/lib/actions/profile", () => ({
  updateProfileAction: vi.fn(),
}));

import { ProfileForm } from "./profile-form";

function passwordRefs() {
  const refs = [
    { current: { value: "current-secret" } },
    { current: { value: "new-secret" } },
    { current: { value: "confirm-secret" } },
  ];
  mocks.refs = refs;
  mocks.refIndex = 0;
  return refs;
}

describe("ProfileForm password field clearing", () => {
  beforeEach(() => {
    mocks.state = undefined;
    mocks.refs = [];
    mocks.refIndex = 0;
  });

  it("clears all password inputs after a successful save", () => {
    const refs = passwordRefs();
    mocks.state = { ok: true, message: "success" };

    ProfileForm({
      name: "Test User",
      email: "test@example.test",
      hasLocalPassword: true,
      isSsoUser: false,
    });

    expect(refs.map((ref) => ref.current?.value)).toEqual(["", "", ""]);
  });

  it("keeps password inputs when the save fails", () => {
    const refs = passwordRefs();
    mocks.state = {
      ok: false,
      message: "errors.currentPasswordIncorrect",
      field: "currentPassword",
    };

    ProfileForm({
      name: "Test User",
      email: "test@example.test",
      hasLocalPassword: true,
      isSsoUser: false,
    });

    expect(refs.map((ref) => ref.current?.value)).toEqual([
      "current-secret",
      "new-secret",
      "confirm-secret",
    ]);
  });
});
