import { describe, expect, it } from "vitest";

import { storageSettingsSchema } from "./schema";

describe("storageSettingsSchema", () => {
  it("allows local storage without cloud fields", () => {
    const parsed = storageSettingsSchema.parse({ provider: "local" });
    expect(parsed.provider).toBe("local");
    expect(parsed.s3Bucket).toBe("");
  });

  it("requires all S3 credentials and destination fields for S3", () => {
    const result = storageSettingsSchema.safeParse({
      provider: "s3",
      s3Bucket: "bucket",
      s3Region: " ",
    });
    expect(result.success).toBe(false);
    if (result.success) throw new Error("expected failure");
    expect(result.error.issues.map((issue) => issue.path[0])).toEqual([
      "s3Region",
      "s3AccessKeyId",
      "s3SecretAccessKey",
    ]);

    expect(
      storageSettingsSchema.safeParse({
        provider: "s3",
        s3Bucket: "bucket",
        s3Region: "us-east-1",
        s3AccessKeyId: "AKIA-TEST",
        s3SecretAccessKey: "secret",
      }).success,
    ).toBe(true);
  });

  it("requires Azure connection and container fields for Azure", () => {
    const result = storageSettingsSchema.safeParse({
      provider: "azure",
      azureContainerName: "",
    });
    expect(result.success).toBe(false);
    if (result.success) throw new Error("expected failure");
    expect(result.error.issues.map((issue) => issue.path[0])).toEqual([
      "azureConnectionString",
      "azureContainerName",
    ]);

    expect(
      storageSettingsSchema.safeParse({
        provider: "azure",
        azureConnectionString:
          "DefaultEndpointsProtocol=https;AccountName=test;AccountKey=secret;",
        azureContainerName: "evidence",
      }).success,
    ).toBe(true);
  });
});
