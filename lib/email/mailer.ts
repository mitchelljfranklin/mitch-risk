import { render } from "react-email";
import { type Prisma } from "../../prisma/generated/prisma/client";
import { marked } from "marked";
import nodemailer, { type Transporter } from "nodemailer";
import { createTranslator } from "next-intl";

import { DynamicEmail } from "@/emails/dynamic";
import { env } from "@/lib/env";
import { localeDirection } from "@/lib/i18n/config";
import { loadMessages, type Translate } from "@/lib/i18n/messages";
import {
  getEmailSecret,
  getEmailSettings,
  getEmailTemplateSettings,
  getOrganizationSettings,
  getTrustCenterSettings,
} from "@/lib/settings";
import { localizeEmailTemplates } from "@/lib/settings/email-template-defaults";
import {
  createNotificationLogForMailer,
  updateClaimedNotificationLogRecord,
  updateNotificationLogRecord,
} from "@/lib/db/notifications";

async function getTransporter(): Promise<Transporter | null> {
  const settings = await getEmailSettings();
  if (!settings.smtpHost) {
    return null;
  }

  const password = await getEmailSecret();

  const user = settings.smtpUser || undefined;
  const pass = password || undefined;
  const auth = user || pass ? { user, pass } : undefined;

  return nodemailer.createTransport({
    host: settings.smtpHost,
    port: settings.smtpPort,
    secure: settings.smtpPort === 465,
    auth,
  });
}

function replaceTokens(text: string, tokens: Record<string, string>): string {
  return text.replace(
    /\{\{(\w+)\}\}/g,
    (_fullMatch, key) => tokens[key] ?? `{{${key}}}`,
  );
}

type TemplateType =
  | "invite"
  | "invite-password"
  | "reminder"
  | "escalation"
  | "submission"
  | "clarification"
  | "reset"
  | "expiry";

export type SendEmailResult = {
  ok: boolean;
  subject: string;
  notificationLogId: string;
};

export type SendEmailOptions = {
  assessmentId?: string;
  sentById?: string;
  updateLogId?: string;
  updateLogClaimedAt?: Date;
  dedupeKey?: string;
  reserveDedupe?: boolean;
};

async function createNotificationLog(
  data: Prisma.NotificationLogCreateInput,
): Promise<string> {
  try {
    const created = await createNotificationLogForMailer(data);
    return created.id;
  } catch (logError: unknown) {
    console.error(
      "Failed to create notification log:",
      logError instanceof Error ? logError.message : String(logError),
    );
    return "";
  }
}

const NOTIFICATION_LOG_UPDATE_ATTEMPTS = 3;

async function updateNotificationLogStatus(
  notificationLogId: string,
  status: string,
  errorMessageValue: string | null,
  claimedAt?: Date,
): Promise<void> {
  if (!notificationLogId) return;
  const data: Prisma.NotificationLogUpdateInput = {
    status,
    errorMessage: errorMessageValue,
    ...(status === "SENT" ? { sentAt: new Date() } : {}),
  };
  for (
    let attempt = 1;
    attempt <= NOTIFICATION_LOG_UPDATE_ATTEMPTS;
    attempt += 1
  ) {
    try {
      if (claimedAt) {
        await updateClaimedNotificationLogRecord(
          notificationLogId,
          claimedAt,
          data,
        );
      } else {
        await updateNotificationLogRecord(notificationLogId, data);
      }
      return;
    } catch (updateError: unknown) {
      if (attempt === NOTIFICATION_LOG_UPDATE_ATTEMPTS) {
        console.warn(
          "Failed to update notification log status:",
          updateError instanceof Error
            ? updateError.message
            : String(updateError),
        );
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * 50));
    }
  }
}

export async function sendEmail(
  to: string,
  templateType: TemplateType,
  tokens: Record<string, string>,
  options?: SendEmailOptions,
): Promise<SendEmailResult> {
  const [emailSettings, storedTemplates, organization] = await Promise.all([
    getEmailSettings(),
    getEmailTemplateSettings(),
    getOrganizationSettings(),
  ]);
  const locale = organization.defaultLocale;
  const messages = await loadMessages(locale);
  const translations = createTranslator({
    locale,
    messages,
    namespace: "Email",
  }) as unknown as Translate;
  const templates = localizeEmailTemplates(storedTemplates, locale);

  const subjectByType: Record<TemplateType, string> = {
    invite: templates.inviteSubject,
    "invite-password": templates.invitePasswordSubject,
    reminder: templates.reminderSubject,
    escalation: templates.escalationSubject,
    submission: templates.submissionSubject,
    clarification: templates.clarificationSubject,
    reset: templates.resetSubject,
    expiry: templates.expirySubject,
  };
  const bodyByType: Record<TemplateType, string> = {
    invite: templates.inviteBody,
    "invite-password": templates.invitePasswordBody,
    reminder: templates.reminderBody,
    escalation: templates.escalationBody,
    submission: templates.submissionBody,
    clarification: templates.clarificationBody,
    reset: templates.resetBody,
    expiry: templates.expiryBody,
  };

  const subject = subjectByType[templateType];
  const body = bodyByType[templateType];
  const tokenValues = { appName: organization.name, ...tokens };

  const resolvedSubject = replaceTokens(subject, tokenValues);
  let resolvedBody = replaceTokens(body, tokenValues);

  // Trust center footer: injected at send time (stored templates are never
  // mutated) for invite types when the organisation opts in and the public
  // page is enabled. The mailer decides internally so every current and
  // future invite call site gets the footer without remembering to ask.
  if (templateType === "invite" || templateType === "invite-password") {
    const trustSettings = await getTrustCenterSettings();
    if (trustSettings.enabled && trustSettings.includeInInvites) {
      const trustUrl = `${env.APP_URL}/trust`;
      if (!resolvedBody.includes(trustUrl)) {
        resolvedBody += `\n\n---\n\n${translations("trustFooter", { url: trustUrl })}`;
      }
    }
  }

  const htmlBody = await marked.parse(resolvedBody);

  const notificationLogId = options?.updateLogId
    ? options.updateLogId
    : await createNotificationLog({
        assessment: options?.assessmentId
          ? { connect: { id: options.assessmentId } }
          : undefined,
        type: templateType.toUpperCase(),
        sentTo: to,
        subject: resolvedSubject,
        // Reserve scheduler dedupe sends before SMTP so a failed post-send
        // status write cannot cause the same window to send again.
        status: options?.reserveDedupe ? "SENT" : "FAILED",
        ...(options?.dedupeKey ? { dedupeKey: options.dedupeKey } : {}),
        sentBy: options?.sentById
          ? { connect: { id: options.sentById } }
          : undefined,
      });
  if (!notificationLogId && options?.dedupeKey) {
    return { ok: false, subject: resolvedSubject, notificationLogId: "" };
  }

  const transport = await getTransporter();
  if (!transport) {
    await updateNotificationLogStatus(
      notificationLogId,
      "FAILED",
      translations("smtpNotConfigured"),
      options?.updateLogClaimedAt,
    );
    return { ok: false, subject: resolvedSubject, notificationLogId };
  }

  const emailFrom =
    emailSettings.fromAddress ||
    emailSettings.smtpUser ||
    resolveDefaultEmailFrom();

  try {
    const html = await render(
      DynamicEmail({
        heading: resolvedSubject,
        body: resolvedBody,
        htmlBody,
        footer: translations("footer", { appName: organization.name }),
        language: locale,
        direction: localeDirection(locale),
      }),
    );
    await transport.sendMail({
      from: `${emailSettings.fromName} <${emailFrom}>`,
      to,
      subject: resolvedSubject,
      html,
    });

    await updateNotificationLogStatus(
      notificationLogId,
      "SENT",
      null,
      options?.updateLogClaimedAt,
    );
    return { ok: true, subject: resolvedSubject, notificationLogId };
  } catch (sendError: unknown) {
    const reason =
      sendError instanceof Error ? sendError.message : "unknown error";
    console.error("Failed to send email:", reason);
    await updateNotificationLogStatus(
      notificationLogId,
      "FAILED",
      translations("sendFailed", { reason }),
      options?.updateLogClaimedAt,
    );
    return { ok: false, subject: resolvedSubject, notificationLogId };
  }
}

function resolveDefaultEmailFrom(): string {
  try {
    const { hostname } = new URL(env.APP_URL);
    if (hostname) return `noreply@${hostname}`;
  } catch {
    // Fall through to a neutral fallback when APP_URL is malformed.
  }
  return "noreply@localhost";
}

export async function sendBoardPackEmail(
  to: string,
  pdfBuffer: Buffer,
  options: { filename: string; date: string },
): Promise<SendEmailResult> {
  const [emailSettings, organization] = await Promise.all([
    getEmailSettings(),
    getOrganizationSettings(),
  ]);
  const locale = organization.defaultLocale;
  const messages = await loadMessages(locale);
  const translations = createTranslator({
    locale,
    messages,
    namespace: "Email",
  }) as unknown as Translate;
  const tokens = {
    appName: organization.name,
    date: options.date,
    portfolioUrl: `${env.APP_URL}/reports/portfolio`,
  };
  const subject = translations("boardPackSubject", tokens);
  const body = translations("boardPackBody", tokens);
  const htmlBody = await marked.parse(body);

  const notificationLogId = await createNotificationLog({
    type: "BOARD_PACK",
    sentTo: to,
    subject,
    // Reserve delivery before SMTP so board-pack dedupe does not depend on a
    // post-send status update; failures below still flip the row to FAILED.
    status: "SENT",
  });
  if (!notificationLogId) {
    return { ok: false, subject, notificationLogId: "" };
  }
  const transport = await getTransporter();
  if (!transport) {
    await updateNotificationLogStatus(
      notificationLogId,
      "FAILED",
      translations("smtpNotConfigured"),
    );
    return { ok: false, subject, notificationLogId };
  }

  const emailFrom =
    emailSettings.fromAddress ||
    emailSettings.smtpUser ||
    resolveDefaultEmailFrom();

  try {
    const html = await render(
      DynamicEmail({
        heading: subject,
        body,
        htmlBody,
        footer: translations("footer", { appName: organization.name }),
        language: locale,
        direction: localeDirection(locale),
      }),
    );
    await transport.sendMail({
      from: `${emailSettings.fromName} <${emailFrom}>`,
      to,
      subject,
      html,
      attachments: [
        {
          filename: options.filename,
          content: pdfBuffer,
          contentType: "application/pdf",
        },
      ],
    });
    await updateNotificationLogStatus(notificationLogId, "SENT", null);
    return { ok: true, subject, notificationLogId };
  } catch (sendError: unknown) {
    const reason =
      sendError instanceof Error ? sendError.message : "unknown error";
    console.error("Failed to send board pack email:", reason);
    await updateNotificationLogStatus(
      notificationLogId,
      "FAILED",
      translations("sendFailed", { reason }),
    );
    return { ok: false, subject, notificationLogId };
  }
}

export async function sendTestEmail(
  to: string,
  sentById?: string,
  updateLogId?: string,
  updateLogClaimedAt?: Date,
): Promise<{ ok: boolean; message: string }> {
  const settings = await getEmailSettings();
  const organization = await getOrganizationSettings();
  const locale = organization.defaultLocale;
  const messages = await loadMessages(locale);
  const translations = createTranslator({
    locale,
    messages,
    namespace: "Email",
  }) as unknown as Translate;
  if (!settings.smtpHost) {
    const message = translations("smtpNotConfigured");
    if (updateLogId) {
      await updateNotificationLogStatus(
        updateLogId,
        "FAILED",
        message,
        updateLogClaimedAt,
      );
    }
    return { ok: false, message };
  }

  const transport = await getTransporter();
  if (!transport) {
    const message = translations("transporterFailed");
    if (updateLogId) {
      await updateNotificationLogStatus(
        updateLogId,
        "FAILED",
        message,
        updateLogClaimedAt,
      );
    }
    return { ok: false, message };
  }

  const subject = translations("testSubject", { appName: organization.name });

  const notificationLogId = updateLogId
    ? updateLogId
    : await createNotificationLog({
        type: "TEST",
        sentTo: to,
        subject,
        status: "FAILED",
        sentBy: sentById ? { connect: { id: sentById } } : undefined,
      });

  const emailFrom =
    settings.fromAddress || settings.smtpUser || resolveDefaultEmailFrom();

  try {
    await transport.sendMail({
      from: `${settings.fromName} <${emailFrom}>`,
      to,
      subject,
      text: translations("testBody"),
    });

    await updateNotificationLogStatus(
      notificationLogId,
      "SENT",
      null,
      updateLogClaimedAt,
    );
    return { ok: true, message: translations("testSent") };
  } catch (sendError: unknown) {
    const reason =
      sendError instanceof Error ? sendError.message : "unknown error";
    const errorMessage = translations("sendFailed", { reason });
    await updateNotificationLogStatus(
      notificationLogId,
      "FAILED",
      errorMessage,
      updateLogClaimedAt,
    );
    return { ok: false, message: errorMessage };
  }
}
