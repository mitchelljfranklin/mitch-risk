import { Inbox, Mail } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { getEmailSettings, getEmailTemplateSettings } from "@/lib/settings";
import { EmailForm, SmtpTestForm } from "../email-form";
import { TemplatesManager } from "../templates-manager";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin.email");
  return { title: translations("metaTitle") };
}

export default async function AdminEmailPage() {
  const user = await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const translations = await getTranslations("Admin.email");
  const [email, templates] = await Promise.all([
    getEmailSettings(),
    getEmailTemplateSettings(),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Mail}
        title={translations("title")}
        description={translations("subtitle")}
      />

      <SettingsSection
        icon={Mail}
        title={translations("smtpTitle")}
        description={translations("smtpDescription")}
      >
        <EmailForm
          smtpHost={email.smtpHost}
          smtpPort={email.smtpPort}
          smtpUser={email.smtpUser}
          fromAddress={email.fromAddress}
          fromName={email.fromName}
          smtpPasswordConfigured={email.smtpPasswordConfigured}
        />
        <div className="border-t pt-6">
          <SmtpTestForm currentUserEmail={user.email ?? ""} />
        </div>
      </SettingsSection>

      <SettingsSection
        icon={Inbox}
        title={translations("templatesTitle")}
        description={translations("templatesDescription")}
      >
        <TemplatesManager templates={templates} />
      </SettingsSection>
    </div>
  );
}
