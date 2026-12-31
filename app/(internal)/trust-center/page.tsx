import Link from "next/link";
import {
  ArrowLeft,
  BadgeCheck,
  BookOpen,
  Building2,
  ExternalLink,
  FileText,
  ShieldCheck,
} from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { InfoCallout } from "@/components/info-callout";
import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/section-card";
import { StatCard } from "@/components/stat-card";
import { UrlTabs } from "@/components/url-tabs";
import { BadgesManager } from "@/components/trust-center/badges-manager";
import { DocumentsManager } from "@/components/trust-center/documents-manager";
import { SectionsManager } from "@/components/trust-center/sections-manager";
import { TrustCenterSettingsForm } from "@/components/trust-center/settings-form";
import { SubprocessorsManager } from "@/components/trust-center/subprocessors-manager";
import { requirePermission } from "@/lib/auth";
import { hasWorkspaceLandingPage } from "@/lib/landing";
import { PERMISSIONS } from "@/lib/permissions";
import { getLatestSettingUpdate } from "@/lib/db/audit";
import {
  listTrustCenterBadges,
  listTrustCenterDocuments,
  listTrustCenterSections,
  listTrustCenterSubprocessors,
} from "@/lib/db/trust-center";
import { getTrustCenterSettings } from "@/lib/settings";
import { trustCenterDateToInput } from "@/lib/trust-center-form";

export async function generateMetadata() {
  const translations = await getTranslations("TrustCenterManager");
  return { title: translations("metaTitle") };
}

export default async function TrustCenterPage() {
  const user = await requirePermission(PERMISSIONS.TRUSTCENTER_MANAGE);
  const canReturnToWorkspace = hasWorkspaceLandingPage(user.permissions);
  const translations = await getTranslations("TrustCenterManager");
  const commonTranslations = await getTranslations("TrustCenterManager.common");
  const settingsTranslations = await getTranslations("Admin.trustCenter");
  const shellTranslations = await getTranslations("Shell.admin");
  const dateFormatter = await getFormatter();
  const allowedTabs = ["content", "settings"];

  const [badges, documents, subprocessors, sections, settings, latestUpdate] =
    await Promise.all([
      listTrustCenterBadges(),
      listTrustCenterDocuments(),
      listTrustCenterSubprocessors(),
      listTrustCenterSections(),
      getTrustCenterSettings(),
      getLatestSettingUpdate("trustcenter"),
    ]);
  const badgeViews = badges.map((badge) => ({
    id: badge.id,
    title: badge.title,
    issuer: badge.issuer,
    description: badge.description,
    externalUrl: badge.externalUrl,
    imageKey: badge.imageKey,
    issuedDate: badge.issuedDate
      ? trustCenterDateToInput(badge.issuedDate)
      : null,
    expiresDate: badge.expiresDate
      ? trustCenterDateToInput(badge.expiresDate)
      : null,
    published: badge.published,
  }));
  const summaryItems = [
    {
      key: "badges",
      label: translations("badges.cardTitle"),
      icon: BadgeCheck,
      published: badges.filter((badge) => badge.published).length,
      total: badges.length,
    },
    {
      key: "documents",
      label: translations("documents.cardTitle"),
      icon: FileText,
      published: documents.filter((document) => document.published).length,
      total: documents.length,
    },
    {
      key: "subprocessors",
      label: translations("subprocessors.cardTitle"),
      icon: Building2,
      published: subprocessors.filter((subprocessor) => subprocessor.published)
        .length,
      total: subprocessors.length,
    },
    {
      key: "sections",
      label: translations("sections.cardTitle"),
      icon: BookOpen,
      published: sections.filter((section) => section.published).length,
      total: sections.length,
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={ShieldCheck}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {translations("title")}
            <Badge
              variant="secondary"
              className={
                settings.enabled
                  ? "bg-success/10 text-success-text"
                  : "bg-muted text-muted-foreground"
              }
            >
              {settings.enabled
                ? commonTranslations("published")
                : translations("disabled")}
            </Badge>
          </span>
        }
        description={translations("subtitle")}
        actions={
          <>
            {settings.enabled ? (
              <Button asChild variant="outline" size="sm">
                <Link href="/trust" target="_blank" rel="noopener noreferrer">
                  <ExternalLink aria-hidden="true" className="size-4" />
                  {translations("viewPublic")}
                </Link>
              </Button>
            ) : null}
            {canReturnToWorkspace ? (
              <Button asChild variant="outline" size="sm">
                <Link href="/">
                  <ArrowLeft
                    aria-hidden="true"
                    className="size-4 rtl:rotate-180"
                  />
                  {shellTranslations("backToWorkspace")}
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      {!settings.enabled ? (
        <InfoCallout tone="warning" title={translations("disabled")}>
          {translations("disabledBanner")}
        </InfoCallout>
      ) : null}

      <UrlTabs
        defaultTab="content"
        allowedTabs={allowedTabs}
        scrollable
        className="max-w-full"
      >
        <TabsList>
          <TabsTrigger value="content">
            {translations("tabContent")}
          </TabsTrigger>
          <TabsTrigger value="settings">
            {translations("tabSettings")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="content" className="mt-4 flex flex-col gap-6">
          <InfoCallout title={translations("publishingTitle")}>
            {translations("publishingBody")}
          </InfoCallout>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {summaryItems.map((item) => {
              const SummaryIcon = item.icon;
              return (
                <StatCard
                  key={item.key}
                  label={item.label}
                  value={item.published}
                  suffix={`/ ${item.total}`}
                  icon={<SummaryIcon aria-hidden="true" className="size-4" />}
                  tone="neutral"
                  note={commonTranslations("published")}
                />
              );
            })}
          </div>
          <BadgesManager badges={badgeViews} />
          <DocumentsManager documents={documents} />
          <SubprocessorsManager subprocessors={subprocessors} />
          <SectionsManager sections={sections} />
        </TabsContent>

        <TabsContent value="settings" className="mt-4">
          <SectionCard
            title={settingsTranslations("cardTitle")}
            description={settingsTranslations("cardDescription")}
            actions={
              latestUpdate ? (
                <span className="text-muted-foreground text-sm">
                  {settingsTranslations("lastUpdated", {
                    date: dateFormatter.dateTime(latestUpdate.createdAt, {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: "UTC",
                    }),
                    name:
                      latestUpdate.userName ?? settingsTranslations("system"),
                  })}
                </span>
              ) : undefined
            }
          >
            <TrustCenterSettingsForm
              enabled={settings.enabled}
              intro={settings.intro}
              contactEmail={settings.contactEmail}
              includeInInvites={settings.includeInInvites}
              pageLoadsPerMin={settings.pageLoadsPerMin}
              downloadsPerMin={settings.downloadsPerMin}
            />
          </SectionCard>
        </TabsContent>
      </UrlTabs>
    </div>
  );
}
