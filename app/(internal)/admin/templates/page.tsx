import { FileText } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/page-header";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { coerceSearchParams, type RawSearchParams } from "@/lib/search-params";
import {
  getEmailTemplateSettings,
  getOrganizationSettings,
} from "@/lib/settings";
import {
  DEFAULT_EMAIL_TEMPLATE_TYPE,
  getEmailTemplateDefinition,
} from "@/lib/settings/email-templates";
import { EmailTemplatesForm } from "../email-templates-form";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin.templates");
  return { title: translations("metaTitle") };
}

export default async function AdminTemplatesPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requirePermission(PERMISSIONS.SECURITY_MANAGE);
  const translations = await getTranslations("Admin.templates");
  const searchParameters = coerceSearchParams(await searchParams);
  const [templates, organization] = await Promise.all([
    getEmailTemplateSettings(),
    getOrganizationSettings(),
  ]);
  const requestedDefinition = searchParameters.template
    ? getEmailTemplateDefinition(searchParameters.template)
    : undefined;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={FileText}
        title={translations("title")}
        description={translations("subtitle")}
      />

      <EmailTemplatesForm
        key={requestedDefinition?.type ?? DEFAULT_EMAIL_TEMPLATE_TYPE}
        templates={templates}
        organizationName={organization.name}
        initialTemplate={requestedDefinition?.type}
      />
    </div>
  );
}
