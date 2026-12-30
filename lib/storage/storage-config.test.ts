import { beforeEach, describe, expect, it, vi } from "vitest";

const createS3StorageMock = vi.hoisted(() => vi.fn());
const createAzureBlobStorageMock = vi.hoisted(() => vi.fn());
const getStorageSettingsMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/storage/s3", () => ({
  createS3Storage: createS3StorageMock,
}));

vi.mock("@/lib/storage/azure", () => ({
  createAzureBlobStorage: createAzureBlobStorageMock,
}));

vi.mock("@/lib/settings/index", () => ({
  getStorageSettings: getStorageSettingsMock,
}));

import { getStorage, storageSettingsFingerprint } from "@/lib/storage";

const baseS3Settings = {
  provider: "s3" as const,
  s3Bucket: "mitch-risk-test-bucket",
  s3Region: "us-east-1",
  s3AccessKeyId: "AKIA-TEST-1",
  s3SecretAccessKey: "secret-one",
  azureConnectionString: "",
  azureContainerName: "",
};

beforeEach(() => {
  createS3StorageMock.mockReset();
  createAzureBlobStorageMock.mockReset();
  getStorageSettingsMock.mockReset();
});

describe("storage settings fingerprint", () => {
  it("changes when S3 access key ID or secret changes", () => {
    const original = storageSettingsFingerprint(baseS3Settings);
    expect(
      storageSettingsFingerprint({
        ...baseS3Settings,
        s3AccessKeyId: "AKIA-TEST-2",
      }),
    ).not.toBe(original);
    expect(
      storageSettingsFingerprint({
        ...baseS3Settings,
        s3SecretAccessKey: "secret-two",
      }),
    ).not.toBe(original);
    expect(storageSettingsFingerprint({ ...baseS3Settings })).toBe(original);
  });

  it("reinitializes the S3 client when credentials change", async () => {
    const fakeStorage = {
      save: vi.fn(),
      read: vi.fn(),
      delete: vi.fn(),
      list: vi.fn(),
    };
    createS3StorageMock.mockResolvedValue(fakeStorage);
    getStorageSettingsMock.mockResolvedValueOnce(baseS3Settings);
    await expect(getStorage()).resolves.toBe(fakeStorage);

    getStorageSettingsMock.mockResolvedValueOnce({
      ...baseS3Settings,
      s3Bucket: "mitch-risk-rotated-bucket",
      s3AccessKeyId: "AKIA-ROTATED",
      s3SecretAccessKey: "rotated-secret",
    });
    await expect(getStorage()).resolves.toBe(fakeStorage);

    expect(createS3StorageMock).toHaveBeenCalledTimes(2);
    expect(createS3StorageMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        accessKeyId: "AKIA-TEST-1",
        secretAccessKey: "secret-one",
      }),
    );
    expect(createS3StorageMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        accessKeyId: "AKIA-ROTATED",
        secretAccessKey: "rotated-secret",
      }),
    );
  });

  it("fails closed instead of falling back to local disk", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    createS3StorageMock.mockRejectedValueOnce(new Error("invalid credentials"));
    getStorageSettingsMock.mockResolvedValueOnce({
      ...baseS3Settings,
      s3Bucket: "mitch-risk-broken-bucket",
    });

    await expect(getStorage()).rejects.toThrow(
      "Failed to initialise S3 storage client: invalid credentials",
    );
    expect(consoleError).toHaveBeenCalledWith(
      "Failed to initialise S3 storage client: invalid credentials",
    );
    expect(createAzureBlobStorageMock).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("fails closed for an unreachable Azure configuration", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    createAzureBlobStorageMock.mockRejectedValueOnce(
      new Error("invalid connection string"),
    );
    getStorageSettingsMock.mockResolvedValueOnce({
      provider: "azure",
      s3Bucket: "",
      s3Region: "",
      s3AccessKeyId: "",
      s3SecretAccessKey: "",
      azureConnectionString: "invalid",
      azureContainerName: "evidence",
    });

    await expect(getStorage()).rejects.toThrow(
      "Failed to initialise Azure Blob storage client: invalid connection string",
    );
    expect(consoleError).toHaveBeenCalledWith(
      "Failed to initialise Azure Blob storage client: invalid connection string",
    );
    consoleError.mockRestore();
  });

  it("shares one initialization for concurrent requests with the same fingerprint", async () => {
    const concurrentSettings = {
      ...baseS3Settings,
      s3Bucket: "mitch-risk-concurrent-bucket",
    };
    let resolveS3: (storage: unknown) => void = () => {};
    const pendingS3 = new Promise((resolve) => {
      resolveS3 = resolve;
    });
    createS3StorageMock.mockReturnValueOnce(pendingS3);
    getStorageSettingsMock.mockResolvedValue(concurrentSettings);

    const firstRequest = getStorage();
    const secondRequest = getStorage();
    resolveS3({ save: vi.fn(), read: vi.fn(), delete: vi.fn(), list: vi.fn() });

    await expect(firstRequest).resolves.toBeDefined();
    await expect(secondRequest).resolves.toBeDefined();
    expect(createS3StorageMock).toHaveBeenCalledTimes(1);
  });

  it("does not let a stale in-flight resolution overwrite newer credentials", async () => {
    let resolveOldS3: (storage: unknown) => void = () => {};
    const oldPendingStorage = new Promise((resolve) => {
      resolveOldS3 = resolve;
    });
    const oldSettings = {
      ...baseS3Settings,
      s3Bucket: "mitch-risk-stale-bucket",
      s3AccessKeyId: "AKIA-STALE",
      s3SecretAccessKey: "stale-secret",
    };
    const newerStorage = {
      save: vi.fn(),
      read: vi.fn(),
      delete: vi.fn(),
      list: vi.fn(),
    };
    const newSettings = {
      ...baseS3Settings,
      s3Bucket: "mitch-risk-newer-bucket",
      s3AccessKeyId: "AKIA-NEWER",
      s3SecretAccessKey: "newer-secret",
    };

    createS3StorageMock.mockImplementation(
      (options: { accessKeyId: string }) => {
        if (options.accessKeyId === "AKIA-STALE") {
          return oldPendingStorage;
        }
        return Promise.resolve(newerStorage);
      },
    );
    getStorageSettingsMock.mockResolvedValueOnce(oldSettings);
    const oldRequest = getStorage();
    getStorageSettingsMock.mockResolvedValueOnce(newSettings);
    const newRequest = getStorage();

    resolveOldS3({
      save: vi.fn(),
      read: vi.fn(),
      delete: vi.fn(),
      list: vi.fn(),
    });
    await Promise.all([oldRequest, newRequest]);

    getStorageSettingsMock.mockResolvedValueOnce(newSettings);
    await expect(getStorage()).resolves.toBe(newerStorage);
    expect(createS3StorageMock).toHaveBeenCalledTimes(2);
  });

  it("clears failed initialization so a later retry succeeds", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const retrySettings = {
      ...baseS3Settings,
      s3Bucket: "mitch-risk-retry-bucket",
    };
    const retryStorage = {
      save: vi.fn(),
      read: vi.fn(),
      delete: vi.fn(),
      list: vi.fn(),
    };
    createS3StorageMock
      .mockRejectedValueOnce(new Error("temporary failure"))
      .mockResolvedValueOnce(retryStorage);
    getStorageSettingsMock.mockResolvedValue(retrySettings);

    await expect(getStorage()).rejects.toThrow("temporary failure");
    await expect(getStorage()).resolves.toBe(retryStorage);
    expect(createS3StorageMock).toHaveBeenCalledTimes(2);
    consoleError.mockRestore();
  });

  it("leaves local disk storage unaffected by cloud provider failures", async () => {
    createS3StorageMock.mockRejectedValue(new Error("should not be called"));
    createAzureBlobStorageMock.mockRejectedValue(
      new Error("should not be called"),
    );
    getStorageSettingsMock.mockResolvedValueOnce({
      provider: "local",
      s3Bucket: "",
      s3Region: "",
      s3AccessKeyId: "",
      s3SecretAccessKey: "",
      azureConnectionString: "",
      azureContainerName: "",
    });

    const localStorage = await getStorage();
    expect(typeof localStorage.save).toBe("function");
    expect(typeof localStorage.read).toBe("function");
    expect(typeof localStorage.delete).toBe("function");
    expect(typeof localStorage.list).toBe("function");
    expect(createS3StorageMock).not.toHaveBeenCalled();
    expect(createAzureBlobStorageMock).not.toHaveBeenCalled();
  });
});
