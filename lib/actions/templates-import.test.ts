import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  importTemplateFromJson: vi.fn(),
  logAudit: vi.fn(),
  getCurrentUser: vi.fn(async () => ({ id: "user-1" })),
  requirePermission: vi.fn(async () => ({
    id: "user-1",
    permissions: ["templates:create"],
  })),
  translator: Object.assign(
    (key: string, values?: Record<string, string | number>) =>
      values ? `${key}:${Object.values(values).join(",")}` : key,
    { has: () => true },
  ),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => mocks.translator),
}));
vi.mock("@/lib/auth", () => ({
  requirePermission: mocks.requirePermission,
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock("@/lib/db/audit", () => ({
  logAudit: mocks.logAudit,
  AUDIT_ACTIONS: { IMPORT_TEMPLATE: "IMPORT_TEMPLATE" },
}));
vi.mock("@/lib/db/templates", () => ({
  importTemplateFromJson: mocks.importTemplateFromJson,
}));

import { importTemplateAction } from "@/lib/actions/templates";

function formForJson(text: string) {
  const formData = new FormData();
  formData.set(
    "file",
    new File([text], "template.json", { type: "application/json" }),
  );
  return formData;
}

describe("importTemplateAction", () => {
  beforeEach(() => {
    mocks.importTemplateFromJson.mockReset();
    mocks.logAudit.mockReset();
    mocks.importTemplateFromJson.mockResolvedValue({
      ok: true,
      templateId: "t1",
      name: "Imported",
    });
  });

  it("strips a UTF-8 BOM before parsing and logs the import", async () => {
    const result = await importTemplateAction(
      undefined,
      formForJson('\uFEFF{"name":"Imported","sections":[]}'),
    );

    expect(result).toEqual({ ok: true, message: "success:Imported" });
    expect(mocks.importTemplateFromJson).toHaveBeenCalledWith(
      { name: "Imported", sections: [] },
      mocks.translator,
    );
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "IMPORT_TEMPLATE",
      "Template",
      "t1",
    );
  });

  it("returns a validation error for malformed JSON", async () => {
    const result = await importTemplateAction(
      undefined,
      formForJson("{not json"),
    );

    expect(result).toEqual({ ok: false, error: "invalidJson" });
    expect(mocks.importTemplateFromJson).not.toHaveBeenCalled();
  });

  it("returns success when post-import audit logging fails", async () => {
    mocks.logAudit.mockRejectedValueOnce(new Error("audit down"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const result = await importTemplateAction(
        undefined,
        formForJson('{"name":"Imported","sections":[]}'),
      );

      expect(result).toEqual({ ok: true, message: "success:Imported" });
      expect(mocks.logAudit).toHaveBeenCalledWith(
        "user-1",
        "IMPORT_TEMPLATE",
        "Template",
        "t1",
      );
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
