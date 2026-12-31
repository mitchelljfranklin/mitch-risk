import Link from "next/link";
import { FileText, History, MailOpen } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { InfoCallout } from "@/components/info-callout";
import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/section-card";
import { SettingsSection } from "@/components/settings-section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requirePermission } from "@/lib/auth";
import { env, isLoopbackUrl } from "@/lib/env";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { getEmailSettings } from "@/lib/settings";
import { EmailForm, SmtpTestForm } from "../email-form";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin.email");
  return { title: translations("metaTitle") };
}

export default async function AdminEmailPage() {
  const user = await requirePermission(PERMISSIONS.SECURITY_MANAGE);
  const translations = await getTranslations("Admin.email");
  const email = await getEmailSettings();
  const smtpConfigured = email.smtpHost.trim().length > 0;
  const canViewEmailTracking = hasPermission(
    user.permissions,
    PERMISSIONS.SETTINGS_MANAGE,
  );
  const loopbackWarning =
    smtpConfigured && isLoopbackUrl(env.APP_URL)
      ? translations("loopbackBody", { appUrl: env.APP_URL })
      : null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={MailOpen}
        title={translations("title")}
        description={translations("subtitle")}
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href="/admin/templates">
                <FileText aria-hidden="true" className="size-4" />
                {translations("linkTemplates")}
              </Link>
            </Button>
            {canViewEmailTracking ? (
              <Button asChild variant="outline" size="sm">
                <Link href="/admin/email-tracking">
                  <History aria-hidden="true" className="size-4" />
                  {translations("linkEmailTracking")}
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      {!smtpConfigured ? (
        <InfoCallout tone="warning" title={translations("missingHostTitle")}>
          {translations("missingHostBody")}
        </InfoCallout>
      ) : null}

      {loopbackWarning ? (
        <InfoCallout tone="warning" title={translations("loopbackTitle")}>
          {loopbackWarning}
        </InfoCallout>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          <SettingsSection
            icon={MailOpen}
            title={translations("smtpTitle")}
            description={translations("smtpDescription")}
            actions={
              <Badge
                className={
                  smtpConfigured
                    ? "bg-success/10 text-success-text"
                    : "bg-warning/10 text-warning-text"
                }
              >
                {smtpConfigured
                  ? translations("statusConfigured")
                  : translations("statusNotConfigured")}
              </Badge>
            }
          >
            <EmailForm
              smtpHost={email.smtpHost}
              smtpPort={email.smtpPort}
              smtpUser={email.smtpUser}
              fromAddress={email.fromAddress}
              fromName={email.fromName}
              smtpPasswordConfigured={email.smtpPasswordConfigured}
            />
          </SettingsSection>

          <SectionCard
            title={translations("test.title")}
            description={translations("test.hint")}
          >
            <SmtpTestForm currentUserEmail={user.email ?? ""} />
          </SectionCard>
        </div>

        <aside className="min-w-0">
          <SectionCard
            title={translations("usesTitle")}
            description={translations("usesDescription")}
          >
            <div className="border-border/60 flex flex-col gap-3 border-t pt-4 text-sm">
              <Link
                href="/admin/templates"
                className="text-primary-text inline-flex items-center gap-2 underline-offset-4 hover:underline"
              >
                <FileText aria-hidden="true" className="size-4" />
                {translations("linkTemplates")}
              </Link>
              {canViewEmailTracking ? (
                <Link
                  href="/admin/email-tracking"
                  className="text-primary-text inline-flex items-center gap-2 underline-offset-4 hover:underline"
                >
                  <History aria-hidden="true" className="size-4" />
                  {translations("linkEmailTracking")}
                </Link>
              ) : null}
            </div>
          </SectionCard>
        </aside>
      </div>
    </div>
  );
}
