import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";

import { getClientIp } from "@/lib/client-ip";
import { renderSafeMarkdown } from "@/lib/markdown";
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
import { SectionCard } from "@/components/section-card";
import { ThemeToggle } from "@/components/theme-toggle";
import { ShieldCheck } from "lucide-react";

export const dynamic = "force-dynamic";

function renderMarkdown(markdown: string): string {
  return renderSafeMarkdown(markdown);
}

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
    <div className="bg-background min-h-svh">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-12">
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
              className="h-16 w-auto"
            />
          ) : (
            <ShieldCheck
              aria-hidden="true"
              className="text-muted-foreground size-10"
            />
          )}
          <h1 className="text-2xl font-semibold tracking-tight">
            {translations("title", { orgName: organization.name })}
          </h1>
          {settings.intro ? (
            <div
              className="text-muted-foreground [&_a]:text-primary-text text-sm [&_a]:underline [&_p]:my-2"
              dangerouslySetInnerHTML={{
                __html: renderMarkdown(settings.intro),
              }}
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
                    className="border-border/60 bg-muted/20 flex items-start gap-3 rounded-lg border p-4"
                  >
                    {badge.imageKey ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={`/api/trust/badges/${badge.id}/image?v=${badge.imageKey}`}
                        alt={translations("badgeAlt", { title: badge.title })}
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
                        <span className="text-sm font-medium">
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
                        <p className="text-muted-foreground text-xs">
                          {badge.issuer}
                        </p>
                      ) : null}
                      {dateParts.length > 0 ? (
                        <p className="text-muted-foreground text-xs">
                          {dateParts.join(" · ")}
                        </p>
                      ) : null}
                      {badge.description ? (
                        <p className="text-muted-foreground text-xs">
                          {badge.description}
                        </p>
                      ) : null}
                      {badge.externalUrl ? (
                        <a
                          href={badge.externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary-text text-xs hover:underline"
                        >
                          {translations("verify")}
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
                  className="flex items-center justify-between gap-3 px-6 py-4"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {document.title}
                    </p>
                    {document.description ? (
                      <p className="text-muted-foreground truncate text-xs">
                        {document.description}
                      </p>
                    ) : null}
                    <p className="text-muted-foreground truncate text-xs">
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
                      className="text-primary-text shrink-0 text-sm hover:underline"
                      download={document.file.fileName}
                    >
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
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">{translations("name")}</TableHead>
                  <TableHead scope="col">{translations("purpose")}</TableHead>
                  <TableHead scope="col">{translations("location")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {subprocessors.map((subprocessor) => (
                  <TableRow key={subprocessor.id}>
                    <TableCell className="whitespace-normal">
                      <div className="flex items-center gap-2">
                        {subprocessor.logoKey ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={`/api/trust/subprocessors/${subprocessor.id}/image?v=${subprocessor.logoKey}`}
                            alt={translations("logoAlt", {
                              name: subprocessor.name,
                            })}
                            className="size-6 shrink-0 object-contain"
                          />
                        ) : null}
                        {subprocessor.websiteUrl ? (
                          <a
                            href={subprocessor.websiteUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-primary-text hover:underline"
                          >
                            {subprocessor.name}
                          </a>
                        ) : (
                          subprocessor.name
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground whitespace-normal">
                      {subprocessor.purpose}
                    </TableCell>
                    <TableCell className="text-muted-foreground whitespace-normal">
                      {subprocessor.location}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </SectionCard>
        ) : null}

        {sections.map((section) => (
          <SectionCard key={section.id} title={section.title}>
            <div
              className="[&_a]:text-primary-text text-sm [&_a]:underline [&_li]:ms-4 [&_ol]:list-decimal [&_p]:my-2 [&_ul]:list-disc"
              dangerouslySetInnerHTML={{
                __html: renderMarkdown(section.body),
              }}
            />
          </SectionCard>
        ))}

        {contactEmail ? (
          <footer className="text-muted-foreground border-t pt-6 text-center text-sm">
            {translations("contactPrompt")}{" "}
            <a
              href={`mailto:${contactEmail}`}
              className="text-primary-text hover:underline"
            >
              {contactEmail}
            </a>
          </footer>
        ) : null}
      </div>
    </div>
  );
}
