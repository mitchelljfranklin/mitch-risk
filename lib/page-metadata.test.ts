import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  getTranslations: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock("next-intl/server", () => ({
  getTranslations: mocks.getTranslations,
}));

import { generateGatedMetadataTitle } from "@/lib/page-metadata";
import { PERMISSIONS } from "@/lib/permissions";

function userWithPermissions(permissions: string[]) {
  return { id: "user-1", permissions };
}

beforeEach(() => {
  mocks.getCurrentUser.mockReset();
  mocks.getTranslations.mockReset();
  mocks.getTranslations.mockImplementation(
    async () => (key: string, values?: Record<string, string | number>) =>
      values ? `${key}:${JSON.stringify(values)}` : key,
  );
});

describe("generateGatedMetadataTitle", () => {
  it("does not load record metadata without an authenticated user", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    const load = vi.fn();

    await expect(
      generateGatedMetadataTitle({
        permissions: [PERMISSIONS.VENDORS_VIEW],
        namespace: "Vendors.detail",
        load,
        formatTitle: (value: { name: string }) => value.name,
      }),
    ).resolves.toEqual({ title: "notFound" });
    expect(load).not.toHaveBeenCalled();
  });

  it("does not load record metadata when any required permission is missing", async () => {
    mocks.getCurrentUser.mockResolvedValue(
      userWithPermissions([PERMISSIONS.VENDORS_VIEW]),
    );
    const load = vi.fn();

    await expect(
      generateGatedMetadataTitle({
        permissions: [PERMISSIONS.VENDORS_VIEW, PERMISSIONS.ASSESSMENTS_VIEW],
        namespace: "CompareAssessments",
        load,
        formatTitle: (value: { name: string }) => value.name,
      }),
    ).resolves.toEqual({ title: "notFound" });
    expect(load).not.toHaveBeenCalled();
  });

  it("loads and formats metadata after the permission check passes", async () => {
    mocks.getCurrentUser.mockResolvedValue(
      userWithPermissions([
        PERMISSIONS.VENDORS_VIEW,
        PERMISSIONS.ASSESSMENTS_VIEW,
      ]),
    );
    const load = vi.fn(async () => ({ name: "Acme" }));

    await expect(
      generateGatedMetadataTitle({
        permissions: [PERMISSIONS.VENDORS_VIEW, PERMISSIONS.ASSESSMENTS_VIEW],
        namespace: "CompareAssessments",
        load,
        formatTitle: (value, translations) =>
          translations("metadataTitle", { vendorName: value.name }),
      }),
    ).resolves.toEqual({
      title: 'metadataTitle:{"vendorName":"Acme"}',
    });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("returns the configured not-found title when the record is absent", async () => {
    mocks.getCurrentUser.mockResolvedValue(
      userWithPermissions([PERMISSIONS.ASSESSMENTS_VIEW]),
    );

    await expect(
      generateGatedMetadataTitle({
        permissions: [PERMISSIONS.ASSESSMENTS_VIEW],
        namespace: "Frameworks.heatmap",
        notFoundKey: "metadataNotFound",
        load: async () => null,
        formatTitle: (value: { name: string }) => value.name,
      }),
    ).resolves.toEqual({ title: "metadataNotFound" });
  });
});
