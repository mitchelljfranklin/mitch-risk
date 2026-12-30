import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createFrameworkWithControls: vi.fn(),
  logAudit: vi.fn(),
  requirePermission: vi.fn(async () => ({ id: "user-1" })),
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
}));
vi.mock("@/lib/db/audit", () => ({
  logAudit: mocks.logAudit,
  AUDIT_ACTIONS: { CREATE_FRAMEWORK: "CREATE_FRAMEWORK" },
}));
vi.mock("@/lib/db/frameworks", () => ({
  createFrameworkWithControls: mocks.createFrameworkWithControls,
  deleteFrameworkWithResponsibilityCleanup: vi.fn(),
  getFramework: vi.fn(),
  getMappedControlCountForFramework: vi.fn(),
  updateControlSharedResponsibility: vi.fn(),
}));

import { importFrameworkAction } from "@/lib/actions/frameworks";

function formForCsv(csv: string) {
  const formData = new FormData();
  formData.set("name", "Test Framework");
  formData.set("version", "1.0");
  formData.set(
    "csvFile",
    new File([csv], "framework.csv", { type: "text/csv" }),
  );
  return formData;
}

describe("importFrameworkAction", () => {
  beforeEach(() => {
    mocks.createFrameworkWithControls.mockReset();
    mocks.logAudit.mockReset();
    mocks.createFrameworkWithControls.mockResolvedValue({
      id: "f1",
      name: "Test Framework",
      version: "1.0",
    });
  });

  it("rejects a header-only CSV instead of creating an empty framework", async () => {
    const result = await importFrameworkAction(
      { ok: false, message: "" },
      formForCsv("domain,code,title\n"),
    );
    expect(result.ok).toBe(false);
    expect(result.message).toContain("noRows");
    expect(mocks.createFrameworkWithControls).not.toHaveBeenCalled();
  });

  it("rejects non-CSV files and oversized files before parsing", async () => {
    const wrongType = formForCsv(
      "domain,code,title\nAccess,AC-1,Access policy\n",
    );
    wrongType.set(
      "csvFile",
      new File(["domain,code,title\n"], "framework.txt", {
        type: "text/plain",
      }),
    );
    const wrongTypeResult = await importFrameworkAction(
      { ok: false, message: "" },
      wrongType,
    );
    expect(wrongTypeResult.ok).toBe(false);
    expect(wrongTypeResult.message).toContain("invalidFileType");

    const oversized = formForCsv("x".repeat(1_000_001));
    const oversizedResult = await importFrameworkAction(
      { ok: false, message: "" },
      oversized,
    );
    expect(oversizedResult.ok).toBe(false);
    expect(oversizedResult.message).toContain("tooLarge");
    expect(mocks.createFrameworkWithControls).not.toHaveBeenCalled();
  });

  it("rejects non-string metadata and string file fields without throwing", async () => {
    const formData = formForCsv(
      "domain,code,title\nAccess,AC-1,Access policy\n",
    );
    formData.set("name", new File(["name"], "name.txt"));
    formData.set("version", new File(["1.0"], "version.txt"));
    formData.set("description", new File(["desc"], "description.txt"));
    const metadataResult = await importFrameworkAction(
      { ok: false, message: "" },
      formData,
    );
    expect(metadataResult.ok).toBe(false);
    expect(metadataResult.message).toContain("nameRequired");

    const stringFile = formForCsv(
      "domain,code,title\nAccess,AC-1,Access policy\n",
    );
    stringFile.set("csvFile", "not-a-file");
    const fileResult = await importFrameworkAction(
      { ok: false, message: "" },
      stringFile,
    );
    expect(fileResult.ok).toBe(false);
    expect(fileResult.message).toContain("noFile");
    expect(mocks.createFrameworkWithControls).not.toHaveBeenCalled();
  });

  it("allows guidance to be omitted and skips blank lines", async () => {
    const result = await importFrameworkAction(
      { ok: false, message: "" },
      formForCsv(
        "domain,code,title\n\nAccess,AC-1,Access policy\n\nRisk,RM-1,Risk policy\n",
      ),
    );
    expect(result.ok).toBe(true);
    expect(mocks.createFrameworkWithControls).toHaveBeenCalledTimes(1);
    const input = mocks.createFrameworkWithControls.mock.calls[0]?.[0] as {
      controls: { code: string; guidance: string; order: number }[];
    };
    expect(input.controls).toEqual([
      {
        code: "AC-1",
        domain: "Access",
        guidance: "",
        isSharedResponsibility: false,
        order: 0,
        title: "Access policy",
      },
      {
        code: "RM-1",
        domain: "Risk",
        guidance: "",
        isSharedResponsibility: false,
        order: 1,
        title: "Risk policy",
      },
    ]);
  });
});
