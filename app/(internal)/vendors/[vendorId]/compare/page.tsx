import { firstSearchParam, type RawSearchParams } from "@/lib/search-params";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDown, ArrowLeft, ArrowUp, Scale } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { ComparePairForm } from "@/components/compare-pair-form";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/section-card";
import { requirePermission } from "@/lib/auth";
import { generateGatedMetadataTitle } from "@/lib/page-metadata";
import { PERMISSIONS } from "@/lib/permissions";
import { getAssessment } from "@/lib/db/assessments";
import { getVendor } from "@/lib/db/vendors";
import { compareAssessmentsByLatest } from "@/lib/latest-assessment";
import { computeVisibleQuestionIds } from "@/lib/portal";
import { formatResponseValue } from "@/lib/utils";
import {
  alignComparisonQuestions,
  comparePairedResponses,
  compareRowToneClassName,
} from "@/lib/compare";

export const dynamic = "force-dynamic";

type ComparePageProps = {
  params: Promise<{ vendorId: string }>;
  searchParams: Promise<RawSearchParams>;
};

export async function generateMetadata({
  params,
}: ComparePageProps): Promise<Metadata> {
  return generateGatedMetadataTitle({
    permissions: [PERMISSIONS.VENDORS_VIEW, PERMISSIONS.ASSESSMENTS_VIEW],
    namespace: "CompareAssessments",
    load: async () => {
      const { vendorId } = await params;
      return getVendor(vendorId);
    },
    formatTitle: (vendor, translations) =>
      translations("metadataTitle", { vendorName: vendor.name }),
  });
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
  const searchParameters = await searchParams;
  const leftId = firstSearchParam(searchParameters.left);
  const rightId = firstSearchParam(searchParameters.right);

  const vendor = await getVendor(vendorId);
  if (!vendor) notFound();

  const sortedAssessments = [...vendor.assessments].sort(
    compareAssessmentsByLatest,
  );
  const pickerOptions = sortedAssessments.map((assessment) => ({
    value: assessment.id,
    label: translations("assessmentOption", {
      title: assessment.title,
      status: statusTranslations.has(assessment.status)
        ? statusTranslations(assessment.status)
        : assessment.status.toLowerCase(),
    }),
  }));

  const validLeftId =
    leftId && sortedAssessments.some((assessment) => assessment.id === leftId)
      ? leftId
      : undefined;
  const validRightId =
    rightId && sortedAssessments.some((assessment) => assessment.id === rightId)
      ? rightId
      : undefined;

  const breadcrumbs = (
    <Breadcrumbs
      segments={[
        { label: shellTranslations("vendors"), href: "/vendors" },
        { label: vendor.name, href: `/vendors/${vendorId}` },
        { label: translations("breadcrumb") },
      ]}
    />
  );

  if (!validLeftId || !validRightId) {
    return (
      <div className="flex flex-col gap-6">
        {breadcrumbs}
        <PageHeader
          icon={Scale}
          title={translations("title")}
          description={translations("instructions")}
        />
        {sortedAssessments.length < 2 ? (
          <EmptyState
            compact
            icon="assessments"
            title={translations("notEnoughAssessmentsForVendorTitle")}
            description={translations("notEnoughAssessmentsForVendor")}
            action={
              <Button asChild variant="outline" size="sm">
                <Link href={`/vendors/${vendorId}`}>
                  <ArrowLeft
                    aria-hidden="true"
                    className="size-4 rtl:rotate-180"
                  />
                  {translations("backToVendor")}
                </Link>
              </Button>
            }
          />
        ) : (
          <ComparePairForm
            leftName="left"
            rightName="right"
            leftLabel={translations("leftLabel")}
            rightLabel={translations("rightLabel")}
            leftOptions={pickerOptions}
            rightOptions={pickerOptions}
            leftValue={validLeftId}
            rightValue={validRightId}
            placeholder={translations("selectAssessment")}
            submitLabel={translations("compare")}
          />
        )}
      </div>
    );
  }

  const [left, right] = await Promise.all([
    getAssessment(validLeftId),
    getAssessment(validRightId),
  ]);
  if (!left || left.vendorId !== vendorId) notFound();
  if (!right || right.vendorId !== vendorId) notFound();

  const visibleLeftQuestionIds = computeVisibleQuestionIds(
    left.questions,
    left.responses,
  );
  const visibleRightQuestionIds = computeVisibleQuestionIds(
    right.questions,
    right.responses,
  );
  const questionPairs = alignComparisonQuestions(
    left.questions.filter((question) =>
      visibleLeftQuestionIds.has(question.id),
    ),
    right.questions.filter((question) =>
      visibleRightQuestionIds.has(question.id),
    ),
  );

  const leftResponseMap = new Map(
    left.responses
      .filter((response) =>
        visibleLeftQuestionIds.has(response.assessmentQuestionId),
      )
      .map((response) => [response.assessmentQuestionId, response]),
  );
  const rightResponseMap = new Map(
    right.responses
      .filter((response) =>
        visibleRightQuestionIds.has(response.assessmentQuestionId),
      )
      .map((response) => [response.assessmentQuestionId, response]),
  );

  return (
    <div className="flex flex-col gap-6">
      {breadcrumbs}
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

      {sortedAssessments.length >= 2 ? (
        <ComparePairForm
          leftName="left"
          rightName="right"
          leftLabel={translations("leftLabel")}
          rightLabel={translations("rightLabel")}
          leftOptions={pickerOptions}
          rightOptions={pickerOptions}
          leftValue={validLeftId}
          rightValue={validRightId}
          placeholder={translations("selectAssessment")}
          submitLabel={translations("compare")}
        />
      ) : null}

      <SectionCard flush>
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50">
              <TableHead scope="col">{translations("question")}</TableHead>
              <TableHead scope="col">
                <span dir="auto">{left.title}</span>
              </TableHead>
              <TableHead scope="col">
                <span dir="auto">{right.title}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {questionPairs.map(({ key, left: lq, right: rq }) => {
              const lr = lq ? leftResponseMap.get(lq.id) : undefined;
              const rr = rq ? rightResponseMap.get(rq.id) : undefined;
              const lCompliant = lr?.isCompliant;
              const rCompliant = rr?.isCompliant;

              const diff = comparePairedResponses({
                leftExists: Boolean(lq),
                rightExists: Boolean(rq),
                left: {
                  value: lr?.value,
                  isCompliant: lr?.isCompliant ?? null,
                  isNotApplicable: lr?.isNotApplicable ?? false,
                },
                right: {
                  value: rr?.value,
                  isCompliant: rr?.isCompliant ?? null,
                  isNotApplicable: rr?.isNotApplicable ?? false,
                },
              });

              return (
                <TableRow
                  key={key}
                  className={compareRowToneClassName(
                    diff?.answerChanged ?? false,
                  )}
                >
                  <TableCell className="whitespace-normal">
                    <span dir="auto" className="text-muted-foreground text-xs">
                      {lq?.sectionTitle ?? rq?.sectionTitle ?? "—"}
                    </span>
                    <br />
                    <span dir="auto">{lq?.text ?? rq?.text ?? "—"}</span>
                    <br />
                    <Badge variant="secondary" className="text-xs">
                      {questionTypeTranslations.has(lq?.type ?? rq?.type ?? "")
                        ? questionTypeTranslations(
                            lq?.type ?? rq?.type ?? "FREE_TEXT",
                          )
                        : (lq?.type ?? rq?.type ?? "FREE_TEXT")}
                    </Badge>
                  </TableCell>
                  <TableCell className="align-top whitespace-normal">
                    {lq ? (
                      <>
                        <span
                          dir="auto"
                          className={
                            lCompliant === false
                              ? "text-[var(--rag-red-text)]"
                              : lCompliant === true
                                ? "text-[var(--rag-green-text)]"
                                : "text-muted-foreground"
                          }
                        >
                          {lr?.isNotApplicable
                            ? translations("notApplicable")
                            : formatResponseValue(lr?.value)}
                        </span>
                        {diff?.complianceDegraded ? (
                          <Badge
                            variant="secondary"
                            className="bg-destructive/10 text-destructive-text ms-1 text-xs"
                          >
                            <ArrowDown aria-hidden="true" className="size-3" />
                            <span className="sr-only">
                              {translations("degraded")}
                            </span>
                          </Badge>
                        ) : diff?.complianceImproved ? (
                          <Badge
                            variant="secondary"
                            className="bg-success/10 text-success-text ms-1 text-xs"
                          >
                            <ArrowUp aria-hidden="true" className="size-3" />
                            <span className="sr-only">
                              {translations("improved")}
                            </span>
                          </Badge>
                        ) : null}
                      </>
                    ) : (
                      <span className="text-muted-foreground text-xs">
                        {translations("notInOtherAssessment")}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="align-top whitespace-normal">
                    {rq ? (
                      <>
                        <span
                          dir="auto"
                          className={
                            rCompliant === false
                              ? "text-[var(--rag-red-text)]"
                              : rCompliant === true
                                ? "text-[var(--rag-green-text)]"
                                : "text-muted-foreground"
                          }
                        >
                          {rr?.isNotApplicable
                            ? translations("notApplicable")
                            : formatResponseValue(rr?.value)}
                        </span>
                        {diff?.complianceChanged ? (
                          <Badge variant="outline" className="ms-1 text-xs">
                            {translations("changed")}
                          </Badge>
                        ) : null}
                      </>
                    ) : (
                      <span className="text-muted-foreground text-xs">
                        {translations("notInOtherAssessment")}
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </SectionCard>
    </div>
  );
}
