import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  redirect: vi.fn(),
  getTranslations: vi.fn(),
  requirePermission: vi.fn(),
  getCurrentUser: vi.fn(),
  logAudit: vi.fn(),
  listAuditLogs: vi.fn(),
  listEmailLogs: vi.fn(),
  getOrganizationSettings: vi.fn(),
  updateOrganizationSettings: vi.fn(),
  getEmailSettings: vi.fn(),
  updateEmailSettings: vi.fn(),
  getEmailTemplateSettings: vi.fn(),
  updateEmailTemplateFields: vi.fn(),
  getStorageSettings: vi.fn(),
  saveStorageTestResult: vi.fn(),
  getUpdateSettings: vi.fn(),
  updateUpdateSettings: vi.fn(),
  getApiEnabled: vi.fn(),
  setApiEnabled: vi.fn(),
  setBreakGlassHash: vi.fn(),
  runUpdateCheck: vi.fn(),
  generateBreakGlassToken: vi.fn(),
  hashBreakGlassToken: vi.fn(),
  sendTestEmail: vi.fn(),
  sendEmail: vi.fn(),
  storageSave: vi.fn(),
  storageRead: vi.fn(),
  storageDelete: vi.fn(),
  toggleWebhookEndpoint: vi.fn(),
  canManageWebhookData: vi.fn(),
  validateWebhookTargetWithDns: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next-intl/server", () => ({
  getTranslations: mocks.getTranslations,
}));
vi.mock("@/lib/auth", () => ({
  requirePermission: mocks.requirePermission,
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock("@/lib/db/audit", () => ({
  logAudit: mocks.logAudit,
  listAuditLogs: mocks.listAuditLogs,
  AUDIT_ACTIONS: {
    UPDATE_SETTINGS: "UPDATE_SETTINGS",
    API_KEY_CREATED: "API_KEY_CREATED",
    API_KEY_REVOKED: "API_KEY_REVOKED",
    API_KEY_ENABLED: "API_KEY_ENABLED",
    API_KEY_DELETED: "API_KEY_DELETED",
    RETRY_EMAIL_SEND: "RETRY_EMAIL_SEND",
    CREATE_WEBHOOK: "CREATE_WEBHOOK",
    DELETE_WEBHOOK: "DELETE_WEBHOOK",
    ENABLE_WEBHOOK: "ENABLE_WEBHOOK",
    DISABLE_WEBHOOK: "DISABLE_WEBHOOK",
  },
}));
vi.mock("@/lib/settings", () => ({
  getAppearanceSettings: vi.fn(),
  getAssessmentSettings: vi.fn(),
  getAuditRetention: vi.fn(),
  getCronSettings: vi.fn(),
  getEmailSettings: mocks.getEmailSettings,
  getEmailTemplateSettings: mocks.getEmailTemplateSettings,
  completeScoringRescore: vi.fn(),
  getFileSettings: vi.fn(),
  getOrganizationSettings: mocks.getOrganizationSettings,
  getApiEnabled: mocks.getApiEnabled,
  getSsoSecretConfigured: vi.fn(),
  getSsoSettings: vi.fn(),
  getStorageSettings: mocks.getStorageSettings,
  saveStorageTestResult: mocks.saveStorageTestResult,
  getUpdateSettings: mocks.getUpdateSettings,
  setApiEnabled: mocks.setApiEnabled,
  updateEmailSettings: mocks.updateEmailSettings,
  updateEmailTemplateFields: mocks.updateEmailTemplateFields,
  updateOrganizationSettings: mocks.updateOrganizationSettings,
  updateScoringSettingsWithRescoreState: vi.fn(),
  updateSsoSettingsWithSecrets: vi.fn(),
  updateUpdateSettings: mocks.updateUpdateSettings,
  updateAppearanceSettings: vi.fn(),
  updateStorageSettings: vi.fn(),
  setBreakGlassHash: mocks.setBreakGlassHash,
  updateAssessmentSettings: vi.fn(),
  updateFileSettings: vi.fn(),
  updateAuditRetention: vi.fn(),
}));
vi.mock("@/lib/db/notifications", () => ({
  listEmailLogs: mocks.listEmailLogs,
  updateNotificationLogDedupeKey: vi.fn(),
  upsertEscalationNotificationDedupe: vi.fn(),
  finishNotificationLogRetry: vi.fn(),
  claimNotificationLogRetry: vi.fn(),
  getNotificationLogRetryState: vi.fn(),
}));
vi.mock("@/lib/db/api-keys", () => ({
  createApiKey: vi.fn(),
  deleteApiKeyRecord: vi.fn(),
  getApiKeyDeletionContext: vi.fn(),
  getApiKeyPermissionsContext: vi.fn(),
  setApiKeyDisabled: vi.fn(),
}));
vi.mock("@/lib/db/assessments", () => ({
  getAssessmentForEmailRetry: vi.fn(),
}));
vi.mock("@/lib/db/roles", () => ({ getRole: vi.fn() }));
vi.mock("@/lib/db/webhooks", () => ({
  createWebhookEndpoint: vi.fn(),
  deleteWebhookEndpoint: vi.fn(),
  toggleWebhookEndpoint: mocks.toggleWebhookEndpoint,
}));
vi.mock("@/lib/updates", () => ({
  runUpdateCheck: mocks.runUpdateCheck,
}));
vi.mock("@/lib/break-glass", () => ({
  generateBreakGlassToken: mocks.generateBreakGlassToken,
  hashBreakGlassToken: mocks.hashBreakGlassToken,
}));
vi.mock("@/lib/env", () => ({
  env: {
    APP_URL: "https://app.example.test",
    APP_ENCRYPTION_KEY: "test-encryption-key-000000000000000000",
  },
}));
vi.mock("@/lib/email/mailer", () => ({
  sendTestEmail: mocks.sendTestEmail,
  sendEmail: mocks.sendEmail,
}));
vi.mock("@/lib/webhooks", () => ({
  WEBHOOK_EVENT_VALUES: ["ASSESSMENT_SUBMITTED"],
  WEBHOOK_PLATFORM_VALUES: ["GENERIC"],
  canManageWebhookData: mocks.canManageWebhookData,
  validateWebhookTargetWithDns: mocks.validateWebhookTargetWithDns,
}));
vi.mock("@/lib/sso-policy", () => ({
  NO_AUTO_PROVISION_ROLE_VALUE: "__none__",
  PRESERVE_AUTO_PROVISION_ROLE_VALUE: "__preserve__",
  countConfiguredSsoProviders: vi.fn(),
  getEntraIdTenantIssuerFromEnv: vi.fn(),
  isValidOidcIssuer: vi.fn(),
  isValidSsoAllowedDomain: vi.fn(),
  validateOidcIssuerWithDns: vi.fn(),
}));
vi.mock("@/lib/storage", () => ({
  storage: {
    delete: mocks.storageDelete,
    save: mocks.storageSave,
    read: mocks.storageRead,
  },
}));

import {
  fetchAuditLogsAction,
  fetchEmailLogsAction,
  generateBreakGlassUrlAction,
  resetEmailTemplateAction,
  saveApiSettingsAction,
  saveAuditRetentionSettings,
  saveEmailLogRetentionSettings,
  saveEmailSettings,
  saveEmailTemplateAction,
  saveOrganizationSettings,
  saveSignInSecuritySettings,
  saveSsoSettings,
  saveUpdateSettingsAction,
  sendEmailTemplateSampleAction,
  sendSmtpTestAction,
  testStorageConnectionAction,
  toggleWebhookAction,
} from "@/app/(internal)/admin/actions";
import { updateAssessmentSettings, updateAuditRetention } from "@/lib/settings";
import { getEmailTemplateDefaults } from "@/lib/settings/email-templates";
import { PERMISSIONS } from "@/lib/permissions";

function formDataWith(fields: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

function translator(key: string): string {
  return key;
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) {
    mock.mockReset();
  }
  mocks.getTranslations.mockImplementation(async () => {
    const translate = (key: string) => translator(key);
    return Object.assign(translate, { has: () => false });
  });
  mocks.requirePermission.mockResolvedValue({
    id: "user-1",
    permissions: [
      PERMISSIONS.SETTINGS_MANAGE,
      PERMISSIONS.SECURITY_MANAGE,
      PERMISSIONS.API_MANAGE,
      PERMISSIONS.WEBHOOKS_MANAGE,
      PERMISSIONS.AUDIT_VIEW,
    ],
  });
  mocks.getCurrentUser.mockResolvedValue({ id: "user-1" });
  mocks.logAudit.mockResolvedValue(undefined);
  mocks.canManageWebhookData.mockReturnValue(true);
  mocks.validateWebhookTargetWithDns.mockResolvedValue({ ok: true });
  mocks.toggleWebhookEndpoint.mockResolvedValue(undefined);
});

describe("organization settings action", () => {
  it("returns field errors for invalid name and support email", async () => {
    await expect(
      saveOrganizationSettings(
        undefined,
        formDataWith({ name: "", supportEmail: "", defaultLocale: "en" }),
      ),
    ).resolves.toEqual({
      ok: false,
      message: "errors.nameRequired",
      field: "name",
    });

    await expect(
      saveOrganizationSettings(
        undefined,
        formDataWith({
          name: "   \t ",
          supportEmail: "",
          defaultLocale: "en",
        }),
      ),
    ).resolves.toEqual({
      ok: false,
      message: "errors.nameRequired",
      field: "name",
    });

    await expect(
      saveOrganizationSettings(
        undefined,
        formDataWith({
          name: "Acme",
          supportEmail: "not-an-email",
          defaultLocale: "en",
        }),
      ),
    ).resolves.toEqual({
      ok: false,
      message: "errors.invalidEmail",
      field: "supportEmail",
    });
    expect(mocks.updateOrganizationSettings).not.toHaveBeenCalled();
  });

  it("saves organization settings and audits changed fields", async () => {
    mocks.getOrganizationSettings.mockResolvedValueOnce({
      name: "Old name",
      supportEmail: "",
      defaultLocale: "en",
    });

    await expect(
      saveOrganizationSettings(
        undefined,
        formDataWith({
          name: "New name",
          supportEmail: "support@example.test",
          defaultLocale: "fr",
        }),
      ),
    ).resolves.toEqual({
      ok: true,
      message: "success",
      savedOrganization: {
        name: "New name",
        supportEmail: "support@example.test",
        defaultLocale: "fr",
      },
    });

    expect(mocks.requirePermission).toHaveBeenCalledWith(
      PERMISSIONS.SETTINGS_MANAGE,
    );
    expect(mocks.updateOrganizationSettings).toHaveBeenCalledWith({
      name: "New name",
      supportEmail: "support@example.test",
      defaultLocale: "fr",
    });
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "UPDATE_SETTINGS",
      "Setting",
      "organization",
      { changes: ["name", "supportEmail", "defaultLocale"] },
    );
  });

  it("trims surrounding whitespace from the organization name before saving", async () => {
    mocks.getOrganizationSettings.mockResolvedValueOnce({
      name: "Old name",
      supportEmail: "",
      defaultLocale: "en",
    });

    await expect(
      saveOrganizationSettings(
        undefined,
        formDataWith({
          name: "  Acme Risk  ",
          supportEmail: "",
          defaultLocale: "en",
        }),
      ),
    ).resolves.toEqual({
      ok: true,
      message: "success",
      savedOrganization: {
        name: "Acme Risk",
        supportEmail: "",
        defaultLocale: "en",
      },
    });
    expect(mocks.updateOrganizationSettings).toHaveBeenCalledWith({
      name: "Acme Risk",
      supportEmail: "",
      defaultLocale: "en",
    });
  });
});

describe("email settings and SMTP test actions", () => {
  it("validates email settings and maps field-specific errors", async () => {
    await expect(
      saveEmailSettings(
        undefined,
        formDataWith({
          smtpHost: "smtp.example.test",
          smtpPort: "99999",
          smtpUser: "",
          fromAddress: "noreply@example.test",
          fromName: "Team",
          smtpPassword: "",
        }),
      ),
    ).resolves.toEqual({
      ok: false,
      message: "errors.invalidPort",
      field: "smtpPort",
    });

    await expect(
      saveEmailSettings(
        undefined,
        formDataWith({
          smtpHost: "smtp.example.test",
          smtpPort: "587",
          smtpUser: "",
          fromAddress: "not-an-email",
          fromName: "Team",
          smtpPassword: "",
        }),
      ),
    ).resolves.toEqual({
      ok: false,
      message: "errors.invalidEmail",
      field: "fromAddress",
    });
    expect(mocks.updateEmailSettings).not.toHaveBeenCalled();
  });

  it("saves trimmed SMTP settings and audits the password field name only", async () => {
    mocks.getEmailSettings.mockResolvedValueOnce({
      smtpHost: "old.example.test",
      smtpPort: 587,
      smtpUser: "",
      fromAddress: "old@example.test",
      fromName: "Old Team",
      smtpPasswordConfigured: false,
    });

    await expect(
      saveEmailSettings(
        undefined,
        formDataWith({
          smtpHost: "smtp.example.test",
          smtpPort: "465",
          smtpUser: "mailer",
          fromAddress: "new@example.test",
          fromName: "New Team",
          smtpPassword: "  secret  ",
        }),
      ),
    ).resolves.toEqual({ ok: true, message: "success" });

    expect(mocks.updateEmailSettings).toHaveBeenCalledWith({
      smtpHost: "smtp.example.test",
      smtpPort: 465,
      smtpUser: "mailer",
      fromAddress: "new@example.test",
      fromName: "New Team",
      smtpPassword: "secret",
    });
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "UPDATE_SETTINGS",
      "Setting",
      "email",
      {
        changes: [
          "smtpHost",
          "smtpPort",
          "smtpUser",
          "fromAddress",
          "fromName",
          "smtpPassword",
        ],
      },
    );
    expect(JSON.stringify(mocks.logAudit.mock.calls)).not.toContain("secret");
  });

  it("validates SMTP test recipients and requires a configured host", async () => {
    await expect(
      sendSmtpTestAction(
        undefined,
        formDataWith({ recipient: "not-an-email" }),
      ),
    ).resolves.toEqual({
      ok: false,
      message: "errors.invalidRecipient",
      field: "recipient",
    });
    expect(mocks.sendTestEmail).not.toHaveBeenCalled();

    mocks.getEmailSettings.mockResolvedValueOnce({ smtpHost: "" });
    await expect(
      sendSmtpTestAction(
        undefined,
        formDataWith({ recipient: "ops@example.test" }),
      ),
    ).resolves.toEqual({
      ok: false,
      message: "errors.smtpNotConfigured",
    });
    expect(mocks.sendTestEmail).not.toHaveBeenCalled();
  });

  it("sends the SMTP test, audits success, and passes through failures", async () => {
    mocks.getEmailSettings.mockResolvedValue({ smtpHost: "smtp.example.test" });
    mocks.sendTestEmail.mockResolvedValueOnce({ ok: true });

    await expect(
      sendSmtpTestAction(
        undefined,
        formDataWith({ recipient: " ops@example.test " }),
      ),
    ).resolves.toEqual({ ok: true, message: "testSuccess" });
    expect(mocks.sendTestEmail).toHaveBeenCalledWith(
      "ops@example.test",
      "user-1",
    );
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "UPDATE_SETTINGS",
      "Setting",
      "email.test",
    );

    mocks.logAudit.mockClear();
    mocks.sendTestEmail.mockResolvedValueOnce({
      ok: false,
      message: "SMTP connection refused",
    });
    await expect(
      sendSmtpTestAction(
        undefined,
        formDataWith({ recipient: "ops@example.test" }),
      ),
    ).resolves.toEqual({ ok: false, message: "SMTP connection refused" });
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });
});

describe("storage connection test action", () => {
  const probePayload = Buffer.from("mitch-risk storage probe");
  const translatorCalls: {
    key: string;
    values?: Record<string, unknown>;
  }[] = [];

  beforeEach(() => {
    translatorCalls.length = 0;
    mocks.getTranslations.mockImplementation(async () => {
      const translate = (key: string, values?: Record<string, unknown>) => {
        translatorCalls.push({ key, values });
        return key;
      };
      return Object.assign(translate, { has: () => false });
    });
    mocks.getStorageSettings.mockResolvedValue({ provider: "local" });
    mocks.storageSave.mockResolvedValue(undefined);
    mocks.storageRead.mockResolvedValue(probePayload);
    mocks.storageDelete.mockResolvedValue(undefined);
    mocks.saveStorageTestResult.mockResolvedValue(undefined);
  });

  it("writes, reads and deletes a managed probe and records a passing test", async () => {
    await expect(
      testStorageConnectionAction(undefined, new FormData()),
    ).resolves.toEqual({
      ok: true,
      message: "errors.testOk",
      refresh: true,
    });

    const probeKey = mocks.storageSave.mock.calls[0]?.[0] as string;
    expect(probeKey).toMatch(/^mitch-risk\/healthcheck\/probe-\d+\.txt$/);
    expect(mocks.storageRead).toHaveBeenCalledWith(probeKey);
    expect(mocks.storageDelete).toHaveBeenCalledWith(probeKey);
    expect(mocks.saveStorageTestResult).toHaveBeenCalledWith({
      ok: true,
      testedAt: expect.any(String),
      provider: "local",
    });
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "UPDATE_SETTINGS",
      "Setting",
      "storage.test",
      { ok: true },
    );
  });

  it("reports a read-back mismatch and still removes the probe", async () => {
    mocks.storageRead.mockResolvedValueOnce(Buffer.from("different bytes"));

    await expect(
      testStorageConnectionAction(undefined, new FormData()),
    ).resolves.toEqual({
      ok: false,
      message: "errors.testMismatch",
      refresh: true,
    });
    expect(mocks.storageDelete).toHaveBeenCalledTimes(1);
    expect(mocks.saveStorageTestResult).toHaveBeenCalledWith({
      ok: false,
      testedAt: expect.any(String),
      provider: "local",
    });
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "UPDATE_SETTINGS",
      "Setting",
      "storage.test",
      { ok: false },
    );
  });

  it("reports a generic probe failure, logs detail server-side and cleans up", async () => {
    mocks.storageRead.mockRejectedValueOnce(new Error("read failed"));
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    try {
      await expect(
        testStorageConnectionAction(undefined, new FormData()),
      ).resolves.toEqual({
        ok: false,
        message: "errors.testFailed",
        refresh: true,
      });
      const failureCall = translatorCalls.find(
        (call) => call.key === "errors.testFailed",
      );
      expect(failureCall?.values).toBeUndefined();
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        "Storage connection test failed:",
        "read failed",
      );
      expect(mocks.storageDelete).toHaveBeenCalledTimes(1);
      expect(mocks.saveStorageTestResult).toHaveBeenCalledWith(
        expect.objectContaining({ ok: false, provider: "local" }),
      );
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("stringifies non-Error failures, logs them and skips deletion when save fails", async () => {
    mocks.storageSave.mockRejectedValueOnce("save failed");
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    try {
      await expect(
        testStorageConnectionAction(undefined, new FormData()),
      ).resolves.toEqual({
        ok: false,
        message: "errors.testFailed",
        refresh: true,
      });
      const failureCall = translatorCalls.find(
        (call) => call.key === "errors.testFailed",
      );
      expect(failureCall?.values).toBeUndefined();
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        "Storage connection test failed:",
        "save failed",
      );
      expect(mocks.storageDelete).not.toHaveBeenCalled();
      expect(mocks.saveStorageTestResult).toHaveBeenCalledWith(
        expect.objectContaining({ ok: false, provider: "local" }),
      );
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("requires settings:manage", async () => {
    mocks.requirePermission.mockRejectedValueOnce(new Error("forbidden"));
    await expect(
      testStorageConnectionAction(undefined, new FormData()),
    ).rejects.toThrow("forbidden");
    expect(mocks.requirePermission).toHaveBeenLastCalledWith(
      PERMISSIONS.SETTINGS_MANAGE,
    );
    expect(mocks.storageSave).not.toHaveBeenCalled();
    expect(mocks.saveStorageTestResult).not.toHaveBeenCalled();
  });
});

describe("retention settings actions", () => {
  it("rejects invalid or out-of-range retention inputs", async () => {
    vi.mocked(updateAuditRetention).mockClear();
    vi.mocked(updateAssessmentSettings).mockClear();
    for (const value of [
      " ",
      "-1",
      "1.5",
      "12abc",
      "1e3",
      "3651",
      "999999999999999999999999",
    ]) {
      await expect(
        saveAuditRetentionSettings(
          undefined,
          formDataWith({ auditRetention: value }),
        ),
      ).resolves.toMatchObject({
        ok: false,
        field: "auditRetention",
      });
      await expect(
        saveEmailLogRetentionSettings(
          undefined,
          formDataWith({ emailLogRetention: value }),
        ),
      ).resolves.toMatchObject({
        ok: false,
        field: "emailLogRetention",
      });
    }
    expect(updateAuditRetention).not.toHaveBeenCalled();
    expect(updateAssessmentSettings).not.toHaveBeenCalled();
  });
});

describe("email template actions", () => {
  it("rejects unknown template types and missing fields", async () => {
    await expect(
      saveEmailTemplateAction(
        undefined,
        formDataWith({ type: "unknown", subject: "Hi", body: "Body" }),
      ),
    ).resolves.toEqual({
      ok: false,
      message: "errors.unknownTemplate",
    });

    await expect(
      saveEmailTemplateAction(
        undefined,
        formDataWith({ type: "invite", subject: "Subject", body: "  " }),
      ),
    ).resolves.toEqual({
      ok: false,
      message: "errors.bodyRequired",
      field: "body",
    });
    expect(mocks.updateEmailTemplateFields).not.toHaveBeenCalled();

    await expect(
      resetEmailTemplateAction(undefined, formDataWith({ type: "unknown" })),
    ).resolves.toEqual({
      ok: false,
      message: "errors.unknownTemplate",
    });
    expect(mocks.updateEmailTemplateFields).not.toHaveBeenCalled();
  });

  it("saves custom email template fields with an audit entry", async () => {
    mocks.getEmailTemplateSettings.mockResolvedValueOnce({
      inviteSubject: "Old subject",
      inviteBody: "Old body",
    });

    await expect(
      saveEmailTemplateAction(
        undefined,
        formDataWith({
          type: "invite",
          subject: "  New subject  ",
          body: "  New body  ",
        }),
      ),
    ).resolves.toEqual({ ok: true, message: "templateSaved" });

    expect(mocks.updateEmailTemplateFields).toHaveBeenCalledWith({
      inviteSubject: "New subject",
      inviteBody: "New body",
    });
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "UPDATE_SETTINGS",
      "Setting",
      "email.template.invite",
      { changes: ["inviteSubject", "inviteBody"] },
    );
  });

  it("resets an email template to the built-in defaults", async () => {
    const defaults = getEmailTemplateDefaults();
    mocks.getEmailTemplateSettings.mockResolvedValueOnce({
      inviteSubject: "Custom subject",
      inviteBody: "Custom body",
    });

    await expect(
      resetEmailTemplateAction(undefined, formDataWith({ type: "invite" })),
    ).resolves.toEqual({ ok: true, message: "templateReset" });

    expect(mocks.updateEmailTemplateFields).toHaveBeenCalledWith({
      inviteSubject: defaults.inviteSubject,
      inviteBody: defaults.inviteBody,
    });
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "UPDATE_SETTINGS",
      "Setting",
      "email.template.invite",
      { changes: ["inviteSubject", "inviteBody"] },
    );
  });

  it("rejects invalid recipients and unknown types for sample sends", async () => {
    await expect(
      sendEmailTemplateSampleAction(
        undefined,
        formDataWith({ type: "invite", recipient: "not-an-email" }),
      ),
    ).resolves.toEqual({
      ok: false,
      message: "errors.invalidRecipient",
      field: "recipient",
    });

    await expect(
      sendEmailTemplateSampleAction(
        undefined,
        formDataWith({ type: "unknown", recipient: "ops@example.test" }),
      ),
    ).resolves.toEqual({
      ok: false,
      message: "errors.unknownTemplate",
    });
    expect(mocks.sendEmail).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("sends a sample with sample token values and the real app name", async () => {
    mocks.sendEmail.mockResolvedValueOnce({
      ok: true,
      subject: "Sample",
      notificationLogId: "log-1",
    });

    await expect(
      sendEmailTemplateSampleAction(
        undefined,
        formDataWith({ type: "invite", recipient: " ops@example.test " }),
      ),
    ).resolves.toEqual({ ok: true, message: "sampleSent" });

    expect(mocks.sendEmail).toHaveBeenCalledTimes(1);
    const [recipient, templateType, tokens, options] = mocks.sendEmail.mock
      .calls[0] as [
      string,
      string,
      Record<string, string>,
      { sentById?: string },
    ];
    expect(recipient).toBe("ops@example.test");
    expect(templateType).toBe("invite");
    expect(tokens.vendorName).toBe("Acme Logistics");
    expect(tokens.assessmentTitle).toBe("Annual security review");
    expect(tokens.appName).toBeUndefined();
    expect(options).toEqual({ sentById: "user-1" });
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "UPDATE_SETTINGS",
      "Setting",
      "email.template.sample.invite",
    );
  });

  it("reports a generic failure and skips audit when sample delivery fails", async () => {
    mocks.sendEmail.mockResolvedValueOnce({
      ok: false,
      subject: "Sample",
      notificationLogId: "",
    });

    await expect(
      sendEmailTemplateSampleAction(
        undefined,
        formDataWith({ type: "invite", recipient: "ops@example.test" }),
      ),
    ).resolves.toEqual({ ok: false, message: "errors.sampleFailed" });
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });
});

describe("update settings action", () => {
  it("saves the toggle, runs an immediate check when enabling, and audits", async () => {
    mocks.getUpdateSettings.mockResolvedValueOnce({
      enabled: false,
      latestVersion: "1.0.0",
      releaseUrl: "",
      checkedAt: "",
      lastError: "",
    });

    await saveUpdateSettingsAction(formDataWith({ enabled: "true" }));

    expect(mocks.updateUpdateSettings).toHaveBeenCalledWith({ enabled: true });
    expect(mocks.runUpdateCheck).toHaveBeenCalledWith({ force: true });
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "UPDATE_SETTINGS",
      "Setting",
      "updates",
      { changes: ["enabled"] },
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/health");
  });

  it("disables without running a check and skips audit when unchanged", async () => {
    mocks.getUpdateSettings.mockResolvedValue({
      enabled: false,
      latestVersion: "1.0.0",
      releaseUrl: "",
      checkedAt: "",
      lastError: "",
    });
    mocks.updateUpdateSettings.mockResolvedValue(undefined);

    await saveUpdateSettingsAction(formDataWith({ enabled: "false" }));

    expect(mocks.updateUpdateSettings).toHaveBeenCalledWith({ enabled: false });
    expect(mocks.runUpdateCheck).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/health");
  });
});

describe("security settings authorization", () => {
  it("requires security:manage for SSO, SMTP, email templates, sign-in, and break-glass actions", async () => {
    const actions = [
      () => saveSsoSettings(undefined, formDataWith({})),
      () => saveSignInSecuritySettings(undefined, formDataWith({})),
      () => saveEmailSettings(undefined, formDataWith({})),
      () => sendSmtpTestAction(undefined, formDataWith({})),
      () => saveEmailTemplateAction(undefined, formDataWith({})),
      () => resetEmailTemplateAction(undefined, formDataWith({})),
      () => sendEmailTemplateSampleAction(undefined, formDataWith({})),
      () => generateBreakGlassUrlAction(undefined, formDataWith({})),
    ];
    for (const runAction of actions) {
      mocks.requirePermission.mockRejectedValueOnce(new Error("forbidden"));
      await expect(runAction()).rejects.toThrow("forbidden");
      expect(mocks.requirePermission).toHaveBeenLastCalledWith(
        PERMISSIONS.SECURITY_MANAGE,
      );
    }
  });
});

describe("break-glass URL action", () => {
  it("stores the token hash, audits, and returns the fragment URL", async () => {
    mocks.generateBreakGlassToken.mockReturnValue("token-abc");
    mocks.hashBreakGlassToken.mockResolvedValue("hash-abc");
    mocks.setBreakGlassHash.mockResolvedValue(undefined);

    await expect(
      generateBreakGlassUrlAction(undefined, formDataWith({})),
    ).resolves.toEqual({
      ok: true,
      message: "breakGlass.success",
      url: "https://app.example.test/login#breakGlass=token-abc",
    });

    expect(mocks.requirePermission).toHaveBeenCalledWith(
      PERMISSIONS.SECURITY_MANAGE,
    );
    expect(mocks.hashBreakGlassToken).toHaveBeenCalledWith("token-abc");
    expect(mocks.setBreakGlassHash).toHaveBeenCalledWith("hash-abc");
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "UPDATE_SETTINGS",
      "Setting",
      "sso.breakGlass",
      { change: "break_glass_generated" },
    );
  });
});

describe("API settings and log fetch actions", () => {
  it("saves API enablement with audit and without revalidation", async () => {
    mocks.getApiEnabled.mockResolvedValueOnce(false);
    mocks.setApiEnabled.mockResolvedValue(undefined);

    await expect(
      saveApiSettingsAction(undefined, formDataWith({ enabled: "on" })),
    ).resolves.toEqual({ ok: true, message: "success" });

    expect(mocks.requirePermission).toHaveBeenCalledWith(
      PERMISSIONS.API_MANAGE,
    );
    expect(mocks.setApiEnabled).toHaveBeenCalledWith(true);
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "UPDATE_SETTINGS",
      "Setting",
      "api",
      { changes: ["enabled"] },
    );
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("fetchAuditLogsAction authorizes, sanitizes filters, and returns results", async () => {
    const expected = { entries: [], total: 0, page: 2, pageSize: 50 };
    mocks.listAuditLogs.mockResolvedValueOnce(expected);

    await expect(
      fetchAuditLogsAction({
        action: "LOGIN",
        userId: " user-1 ",
        fromDate: "2026-01-01",
        toDate: "2026-01-31",
        page: 2,
        pageSize: 50,
      }),
    ).resolves.toBe(expected);
    expect(mocks.requirePermission).toHaveBeenCalledWith(
      PERMISSIONS.AUDIT_VIEW,
    );
    expect(mocks.listAuditLogs).toHaveBeenCalledWith({
      action: "LOGIN",
      userId: "user-1",
      fromDate: "2026-01-01",
      toDate: "2026-01-31",
      page: 2,
      pageSize: 50,
    });

    mocks.listAuditLogs.mockResolvedValueOnce({
      entries: [],
      total: 0,
      page: 1,
      pageSize: 10,
    });
    await fetchAuditLogsAction({
      action: "x".repeat(101),
      fromDate: "2026-02-31",
      page: 999999999,
      pageSize: 37,
    });
    expect(mocks.listAuditLogs).toHaveBeenLastCalledWith({
      action: undefined,
      userId: undefined,
      fromDate: undefined,
      toDate: undefined,
      page: 10_000,
      pageSize: 10,
    });
  });

  it("fetchEmailLogsAction authorizes, sanitizes filters, and returns results", async () => {
    const expected = { entries: [], total: 0, page: 2, pageSize: 25 };
    mocks.listEmailLogs.mockResolvedValueOnce(expected);

    await expect(
      fetchEmailLogsAction({
        status: "FAILED",
        type: "EXPIRY",
        recipient: "  ops@example.test  ",
        fromDate: "2026-01-01",
        toDate: "2026-01-31",
        page: 2,
        pageSize: 25,
      }),
    ).resolves.toBe(expected);
    expect(mocks.requirePermission).toHaveBeenCalledWith(
      PERMISSIONS.SETTINGS_MANAGE,
    );
    expect(mocks.listEmailLogs).toHaveBeenCalledWith({
      status: "FAILED",
      type: "EXPIRY",
      recipient: "ops@example.test",
      fromDate: "2026-01-01",
      toDate: "2026-01-31",
      page: 2,
      pageSize: 25,
    });

    mocks.listEmailLogs.mockResolvedValueOnce({
      entries: [],
      total: 0,
      page: 1,
      pageSize: 10,
    });
    await fetchEmailLogsAction({
      status: "BOGUS",
      type: "BOGUS",
      recipient: "x".repeat(201),
      fromDate: "bad",
      page: -4,
      pageSize: 500,
    });
    expect(mocks.listEmailLogs).toHaveBeenLastCalledWith({
      status: undefined,
      type: undefined,
      recipient: undefined,
      fromDate: undefined,
      toDate: undefined,
      page: 1,
      pageSize: 10,
    });
  });
});

describe("toggleWebhookAction", () => {
  it("ignores missing ids and enforces webhook data-management containment", async () => {
    await toggleWebhookAction(formDataWith({ enabled: "true" }));
    expect(mocks.toggleWebhookEndpoint).not.toHaveBeenCalled();

    mocks.canManageWebhookData.mockReturnValueOnce(false);
    await toggleWebhookAction(
      formDataWith({ webhookId: "webhook-1", enabled: "true" }),
    );
    expect(mocks.toggleWebhookEndpoint).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("toggles endpoints and audits enable/disable actions", async () => {
    await toggleWebhookAction(
      formDataWith({ webhookId: "webhook-1", enabled: "true" }),
    );
    expect(mocks.toggleWebhookEndpoint).toHaveBeenCalledWith("webhook-1", true);
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "ENABLE_WEBHOOK",
      "Webhook",
      "webhook-1",
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/webhooks");

    mocks.logAudit.mockClear();
    mocks.toggleWebhookEndpoint.mockClear();
    await toggleWebhookAction(
      formDataWith({ webhookId: "webhook-1", enabled: "false" }),
    );
    expect(mocks.toggleWebhookEndpoint).toHaveBeenCalledWith(
      "webhook-1",
      false,
    );
    expect(mocks.logAudit).toHaveBeenCalledWith(
      "user-1",
      "DISABLE_WEBHOOK",
      "Webhook",
      "webhook-1",
    );
  });
});
