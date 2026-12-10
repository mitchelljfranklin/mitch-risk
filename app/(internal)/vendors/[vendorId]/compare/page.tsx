import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Scale } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Badge } from "@/components/ui/badge";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/section-card";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { getAssessment } from "@/lib/db/assessments";
import { getVendor } from "@/lib/db/vendors";

import { formatResponseValue } from "@/lib/utils";
import { compareResponses } from "@/lib/compare";

export const dynamic = "force-dynamic";

type ComparePageProps = {
  params: Promise<{ vendorId: string }>;
  searchParams: Promise<{ left?: string; right?: string }>;
};

export async function generateMetadata({
  params,
}: ComparePageProps): Promise<Metadata> {
  const translations = await getTranslations("CompareAssessments");
  const { vendorId } = await params;
  const vendor = await getVendor(vendorId);
  if (!vendor) return { title: translations("notFound") };
  return {
    title: translations("metadataTitle", { vendorName: vendor.name }),
  };
}

export default async function ComparePage({
  params,
  searchParams,
}: ComparePageProps) {
  await requirePermission(PERMISSIONS.VENDORS_VIEW);
  await requirePermission(PERMISSIONS.ASSESSMENTS_VIEW);
  const translations = await getTranslations("CompareAssessments");
  const shellTranslations = await getTranslations("Shell.workspace");
  const questionTypeTranslations = await getTranslations(
    "Common.questionTypes",
  );
  const statusTranslations = await getTranslations("Common.assessmentStatuses");
  const { vendorId } = await params;
  const { left: leftId, right: rightId } = await searchParams;

  const vendor = await getVendor(vendorId);
  if (!vendor) notFound();

  if (!leftId || !rightId) {
    return (
      <div className="flex flex-col gap-6">
        <Breadcrumbs
          segments={[
            { label: shellTranslations("vendors"), href: "/vendors" },
            { label: vendor.name, href: `/vendors/${vendorId}` },
            { label: translations("breadcrumb") },
          ]}
        />
        <PageHeader
          icon={Scale}
          title={translations("title")}
          description={translations("instructions")}
        />
        <EmptyState
          compact
          icon="assessments"
          title={translations("title")}
          description={translations("instructions")}
        />
      </div>
    );
  }

  const [left, right] = await Promise.all([
    getAssessment(leftId),
    getAssessment(rightId),
  ]);

  if (!left || left.vendorId !== vendorId) notFound();
  if (!right || right.vendorId !== vendorId) notFound();

  const allQuestionIds = new Set([
    ...left.questions.map((question) => question.id),
    ...right.questions.map((question) => question.id),
  ]);

  const leftResponseMap = new Map(
    left.responses.map((response) => [response.assessmentQuestionId, response]),
  );
  const rightResponseMap = new Map(
    right.responses.map((response) => [
      response.assessmentQuestionId,
      response,
    ]),
  );

  return (
    <div className="flex flex-col gap-6">
      <Breadcrumbs
        segments={[
          { label: shellTranslations("vendors"), href: "/vendors" },
          { label: vendor.name, href: `/vendors/${vendorId}` },
          { label: translations("breadcrumb") },
        ]}
      />
      <PageHeader
        icon={Scale}
        title={translations("title")}
        description={translations("comparisonSubtitle", {
          leftTitle: left.title,
          leftStatus: statusTranslations.has(left.status)
            ? statusTranslations(left.status)
            : left.status.toLowerCase(),
          rightTitle: right.title,
          rightStatus: statusTranslations.has(right.status)
            ? statusTranslations(right.status)
            : right.status.toLowerCase(),
        })}
      />

      <SectionCard flush>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-muted/50 border-b">
                <th scope="col" className="p-3 text-start font-medium">
                  {translations("question")}
                </th>
                <th scope="col" className="p-3 text-start font-medium">
                  {left.title}
                </th>
                <th scope="col" className="p-3 text-start font-medium">
                  {right.title}
                </th>
              </tr>
            </thead>
            <tbody>
              {[...allQuestionIds].map((qId) => {
                const lq = left.questions.find(
                  (question) => question.id === qId,
                );
                const rq = right.questions.find(
                  (question) => question.id === qId,
                );
                const lr = lq ? leftResponseMap.get(lq.id) : undefined;
                const rr = rq ? rightResponseMap.get(rq.id) : undefined;
                const lCompliant = lr?.isCompliant;
                const rCompliant = rr?.isCompliant;
                const changed =
                  String(lr?.value ?? "") !== String(rr?.value ?? "");

                const diff = compareResponses(
                  { value: lr?.value, isCompliant: lr?.isCompliant ?? null },
                  { value: rr?.value, isCompliant: rr?.isCompliant ?? null },
                );

                return (
                  <tr
                    key={qId}
                    className={`border-b ${changed ? "bg-accent/20" : ""}`}
                  >
                    <td className="p-3">
                      <span className="text-muted-foreground text-xs">
                        {lq?.sectionTitle ?? rq?.sectionTitle ?? "—"}
                      </span>
                      <br />
                      <span>{lq?.text ?? rq?.text ?? "—"}</span>
                      <br />
                      <Badge variant="secondary" className="text-xs">
                        {questionTypeTranslations.has(
                          lq?.type ?? rq?.type ?? "",
                        )
                          ? questionTypeTranslations(
                              lq?.type ?? rq?.type ?? "FREE_TEXT",
                            )
                          : (lq?.type ?? rq?.type ?? "FREE_TEXT")}
                      </Badge>
                    </td>
                    <td className="p-3 align-top">
                      <span
                        className={
                          lCompliant === false
                            ? "text-destructive"
                            : lCompliant === true
                              ? "text-[var(--rag-green-text)]"
                              : "text-muted-foreground"
                        }
                      >
                        {lr?.isNotApplicable
                          ? translations("notApplicable")
                          : formatResponseValue(lr?.value)}
                      </span>
                      {diff.complianceDegraded ? (
                        <Badge variant="destructive" className="ms-1 text-xs">
                          ↓
                        </Badge>
                      ) : diff.complianceImproved ? (
                        <Badge
                          variant="secondary"
                          className="ms-1 bg-[var(--rag-green)]/10 text-xs text-[var(--rag-green-text)]"
                        >
                          ↑
                        </Badge>
                      ) : null}
                    </td>
                    <td className="p-3 align-top">
                      <>
                        <span
                          className={
                            rCompliant === false
                              ? "text-destructive"
                              : rCompliant === true
                                ? "text-[var(--rag-green-text)]"
                                : "text-muted-foreground"
                          }
                        >
                          {rr?.isNotApplicable
                            ? translations("notApplicable")
                            : formatResponseValue(rr?.value)}
                        </span>
                        {diff.complianceChanged ? (
                          <Badge variant="outline" className="ms-1 text-xs">
                            {translations("changed")}
                          </Badge>
                        ) : null}
                      </>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
