import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Download, ExternalLink, ShieldCheck } from "lucide-react";

import { getClientIp } from "@/lib/client-ip";
import { rateLimit } from "@/lib/rate-limit";
import {
  getAppearanceSettings,
  getOrganizationSettings,
  getTrustCenterSettings,
} from "@/lib/settings";
import {
  listPublishedTrustCenterBadges,
  listPublishedTrustCenterDocuments,
  listPublishedTrustCenterSections,
  listPublishedTrustCenterSubprocessors,
} from "@/lib/db/trust-center";
import { TRUST_CENTER_DOCUMENT_CATEGORY_LABELS } from "@/lib/schemas/trust-center";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { MarkdownContent } from "@/components/markdown-content";
import { SectionCard } from "@/components/section-card";
import { ThemeToggle } from "@/components/theme-toggle";

export const dynamic = "force-dynamic";

export default async function TrustCenterPublicPage() {
  const requestHeaders = await headers();
  const clientIp = getClientIp(requestHeaders);
  const settings = await getTrustCenterSettings();

  // Disabled leaves no trace: same neutral 404 a wrong URL would get.
  if (!settings.enabled) notFound();
  if (!rateLimit("trust-page", clientIp, settings.pageLoadsPerMin)) notFound();

  const translations = await getTranslations("Trust");
  const formatter = await getFormatter();
  const [organization, appearance, badges, documents, subprocessors, sections] =
    await Promise.all([
      getOrganizationSettings(),
      getAppearanceSettings(),
      listPublishedTrustCenterBadges(),
      listPublishedTrustCenterDocuments(),
      listPublishedTrustCenterSubprocessors(),
      listPublishedTrustCenterSections(),
    ]);

  const contactEmail = settings.contactEmail || organization.supportEmail;
  return (
    <main id="main-content" className="bg-background min-h-svh">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
        <div className="flex items-center justify-end gap-2">
          <LocaleSwitcher />
          <ThemeToggle />
        </div>
        <header className="flex flex-col items-center gap-3 text-center">
          {appearance.logoKey ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`/api/brand/logo?v=${appearance.logoKey}`}
              alt={organization.name}
              className="max-h-16 w-auto max-w-56 object-contain"
            />
          ) : (
            <ShieldCheck
              aria-hidden="true"
              className="text-muted-foreground size-10"
            />
          )}
          <h1
            dir="auto"
            className="text-2xl font-semibold tracking-tight break-words"
          >
            {translations("title", { orgName: organization.name })}
          </h1>
          {settings.intro ? (
            <MarkdownContent
              markdown={settings.intro}
              className="text-muted-foreground text-center text-sm"
            />
          ) : null}
        </header>

        {badges.length > 0 ? (
          <SectionCard title={translations("compliance")}>
            <div className="grid gap-3 sm:grid-cols-2">
              {badges.map((badge) => {
                let badgeStatus: string | null = null;
                if (badge.expired) {
                  badgeStatus = translations("expired");
                } else if (badge.expiringSoon) {
                  badgeStatus = translations("expiringSoon");
                }
                const dateParts: string[] = [];
                if (badge.issuedDate) {
                  dateParts.push(
                    translations("issuedOn", {
                      date: formatter.dateTime(badge.issuedDate, {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                        timeZone: "UTC",
                      }),
                    }),
                  );
                }
                if (badge.expiresDate) {
                  dateParts.push(
                    translations("expiresOn", {
                      date: formatter.dateTime(badge.expiresDate, {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                        timeZone: "UTC",
                      }),
                    }),
                  );
                }
                return (
                  <div
                    key={badge.id}
                    className="border-border/60 bg-muted/20 flex min-w-0 items-start gap-3 rounded-lg border p-4"
                  >
                    {badge.imageKey ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={`/api/trust/badges/${badge.id}/image?v=${badge.imageKey}`}
                        alt={translations("badgeAlt", { title: badge.title })}
                        loading="lazy"
                        className="size-12 shrink-0 object-contain"
                      />
                    ) : (
                      <ShieldCheck
                        aria-hidden="true"
                        className="text-muted-foreground size-8 shrink-0"
                      />
                    )}
                    <div className="flex min-w-0 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          dir="auto"
                          className="text-sm font-medium break-words"
                        >
                          {badge.title}
                        </span>
                        {badgeStatus ? (
                          <Badge
                            variant="secondary"
                            className={
                              badge.expired
                                ? "bg-destructive/10 text-destructive-text"
                                : "bg-warning/10 text-warning-text"
                            }
                          >
                            {badgeStatus}
                          </Badge>
                        ) : null}
                      </div>
                      {badge.issuer ? (
                        <p
                          dir="auto"
                          className="text-muted-foreground text-xs break-words"
                        >
                          {badge.issuer}
                        </p>
                      ) : null}
                      {dateParts.length > 0 ? (
                        <p className="text-muted-foreground text-xs">
                          {dateParts.join(" · ")}
                        </p>
                      ) : null}
                      {badge.description ? (
                        <p
                          dir="auto"
                          className="text-muted-foreground text-xs break-words"
                        >
                          {badge.description}
                        </p>
                      ) : null}
                      {badge.externalUrl ? (
                        <a
                          href={badge.externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary-text inline-flex w-fit items-center gap-1 rounded-sm text-xs font-medium underline-offset-4 hover:underline"
                        >
                          {translations("verify")}
                          <ExternalLink aria-hidden="true" className="size-3" />
                        </a>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </SectionCard>
        ) : null}

        {documents.length > 0 ? (
          <SectionCard title={translations("documents")} flush>
            <div className="divide-border/60 flex flex-col divide-y">
              {documents.map((document) => (
                <div
                  key={document.id}
                  className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                >
                  <div className="min-w-0">
                    <p dir="auto" className="text-sm font-medium break-words">
                      {document.title}
                    </p>
                    {document.description ? (
                      <p
                        dir="auto"
                        className="text-muted-foreground text-xs break-words"
                      >
                        {document.description}
                      </p>
                    ) : null}
                    <p className="text-muted-foreground text-xs break-words">
                      {translations.has(`categories.${document.category}`)
                        ? translations(`categories.${document.category}`)
                        : (TRUST_CENTER_DOCUMENT_CATEGORY_LABELS[
                            document.category
                          ] ?? document.category)}
                      {document.file
                        ? ` · ${formatter.number(
                            document.file.sizeBytes / 1024,
                            {
                              style: "unit",
                              unit: "kilobyte",
                              unitDisplay: "short",
                              maximumFractionDigits: 0,
                            },
                          )}`
                        : ""}
                    </p>
                  </div>
                  {document.file ? (
                    <a
                      href={`/api/trust/documents/${document.id}`}
                      className="text-primary-text inline-flex shrink-0 items-center gap-1.5 rounded-sm text-sm font-medium underline-offset-4 hover:underline"
                      download={document.file.fileName}
                    >
                      <Download aria-hidden="true" className="size-4" />
                      {translations("download")}
                    </a>
                  ) : null}
                </div>
              ))}
            </div>
          </SectionCard>
        ) : null}

        {subprocessors.length > 0 ? (
          <SectionCard title={translations("subprocessors")} flush>
            <Table className="block sm:table">
              <TableHeader className="hidden sm:table-header-group">
                <TableRow>
                  <TableHead scope="col">{translations("name")}</TableHead>
                  <TableHead scope="col">{translations("purpose")}</TableHead>
                  <TableHead scope="col">{translations("location")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="block sm:table-row-group">
                {subprocessors.map((subprocessor) => (
                  <TableRow
                    key={subprocessor.id}
                    className="block p-4 sm:table-row sm:p-0"
                  >
                    <TableCell className="block p-0 py-1 whitespace-normal sm:table-cell sm:px-4 sm:py-3">
                      <div className="flex items-center gap-2">
                        {subprocessor.logoKey ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={`/api/trust/subprocessors/${subprocessor.id}/image?v=${subprocessor.logoKey}`}
                            alt={translations("logoAlt", {
                              name: subprocessor.name,
                            })}
                            loading="lazy"
                            className="size-6 shrink-0 object-contain"
                          />
                        ) : null}
                        {subprocessor.websiteUrl ? (
                          <a
                            href={subprocessor.websiteUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            dir="auto"
                            className="text-primary-text rounded-sm underline-offset-4 hover:underline"
                          >
                            {subprocessor.name}
                          </a>
                        ) : (
                          <span dir="auto" className="break-words">
                            {subprocessor.name}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell
                      dir="auto"
                      className="text-muted-foreground block p-0 py-1 break-words whitespace-normal sm:table-cell sm:px-4 sm:py-3"
                    >
                      <span className="text-foreground me-1 font-medium sm:hidden">
                        {translations("purpose")}:
                      </span>
                      {subprocessor.purpose}
                    </TableCell>
                    <TableCell
                      dir="auto"
                      className="text-muted-foreground block p-0 py-1 break-words whitespace-normal sm:table-cell sm:px-4 sm:py-3"
                    >
                      <span className="text-foreground me-1 font-medium sm:hidden">
                        {translations("location")}:
                      </span>
                      {subprocessor.location}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </SectionCard>
        ) : null}

        {sections.map((section) => (
          <SectionCard
            key={section.id}
            title={<span dir="auto">{section.title}</span>}
          >
            <MarkdownContent markdown={section.body} />
          </SectionCard>
        ))}

        {contactEmail ? (
          <footer className="text-muted-foreground border-t pt-6 text-center text-sm">
            {translations("contactPrompt")}{" "}
            <a
              href={`mailto:${contactEmail}`}
              className="text-primary-text rounded-sm underline-offset-4 hover:underline"
            >
              {contactEmail}
            </a>
          </footer>
        ) : null}
      </div>
    </main>
  );
}
