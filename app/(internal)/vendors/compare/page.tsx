import { firstSearchParam, type RawSearchParams } from "@/lib/search-params";
import { ArrowDown, ArrowUp, Scale } from "lucide-react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { ComparePairForm } from "@/components/compare-pair-form";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { SectionCard } from "@/components/section-card";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS } from "@/lib/permissions";
import { getAssessment } from "@/lib/db/assessments";
import { getVendor, listVendorOptions } from "@/lib/db/vendors";
import { ScoreBadge } from "@/components/score-badge";
import { compareAssessmentsByLatest } from "@/lib/latest-assessment";
import { computeVisibleQuestionIds } from "@/lib/portal";
import { formatResponseValue } from "@/lib/utils";
import {
  alignComparisonQuestions,
  compareResponses,
  compareRowToneClassName,
  isComparisonRowChanged,
} from "@/lib/compare";
import { getScoringSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("CompareVendors");
  return { title: translations("metaTitle") };
}

type ComparePageProps = {
  searchParams: Promise<RawSearchParams>;
};

export default async function CompareVendorsPage({
  searchParams,
}: ComparePageProps) {
  await requirePermission(PERMISSIONS.VENDORS_VIEW);
  await requirePermission(PERMISSIONS.ASSESSMENTS_VIEW);
  const translations = await getTranslations("CompareVendors");
  const shellTranslations = await getTranslations("Shell.workspace");
  const questionTypeTranslations = await getTranslations(
    "Common.questionTypes",
  );
  const statusTranslations = await getTranslations("Common.assessmentStatuses");
  const searchParameters = await searchParams;
  const vendorAId = firstSearchParam(searchParameters.a);
  const vendorBId = firstSearchParam(searchParameters.b);
  const vendorOptions = await listVendorOptions();
  const pickerOptions = vendorOptions.map((vendor) => ({
    value: vendor.id,
    label: vendor.name,
  }));

  function renderPicker(leftValue?: string, rightValue?: string) {
    if (vendorOptions.length < 2) {
      return (
        <EmptyState
          compact
          icon="vendors"
          title={translations("notEnoughVendorsTitle")}
          description={translations("notEnoughVendorsDescription")}
        />
      );
    }
    return (
      <ComparePairForm
        leftName="a"
        rightName="b"
        leftLabel={translations("vendorA")}
        rightLabel={translations("vendorB")}
        leftOptions={pickerOptions}
        rightOptions={pickerOptions}
        leftValue={leftValue}
        rightValue={rightValue}
        placeholder={translations("selectVendor")}
        submitLabel={translations("compare")}
      />
    );
  }

  if (!vendorAId || !vendorBId) {
    return (
      <div className="flex flex-col gap-6">
        <Breadcrumbs
          segments={[
            { label: shellTranslations("vendors"), href: "/vendors" },
            { label: translations("breadcrumb") },
          ]}
        />
        <PageHeader
          icon={Scale}
          title={translations("title")}
          description={translations("subtitle")}
        />
        {renderPicker(vendorAId, vendorBId)}
      </div>
    );
  }

  if (vendorAId === vendorBId) {
    redirect(`/vendors/${vendorAId}/compare`);
  }

  const [vendorA, vendorB] = await Promise.all([
    getVendor(vendorAId),
    getVendor(vendorBId),
  ]);

  if (!vendorA || !vendorB) notFound();

  const scoredStatuses = new Set(["SUBMITTED", "UNDER_REVIEW", "COMPLETED"]);
  const completedA = [...vendorA.assessments]
    .filter(
      (assessment) =>
        scoredStatuses.has(assessment.status) && assessment.score !== null,
    )
    .sort(compareAssessmentsByLatest)[0];
  const completedB = [...vendorB.assessments]
    .filter(
      (assessment) =>
        scoredStatuses.has(assessment.status) && assessment.score !== null,
    )
    .sort(compareAssessmentsByLatest)[0];

  if (!completedA || !completedB) {
    return (
      <div className="flex flex-col gap-6">
        <Breadcrumbs
          segments={[
            { label: shellTranslations("vendors"), href: "/vendors" },
            { label: translations("breadcrumb") },
          ]}
        />
        <PageHeader
          icon={Scale}
          title={translations("title")}
          description={translations("comparisonSubtitle", {
            vendorA: vendorA.name,
            vendorB: vendorB.name,
          })}
        />
        {renderPicker(vendorAId, vendorBId)}
        <EmptyState
          compact
          icon="assessments"
          title={translations("notEnoughAssessmentsTitle")}
          description={translations("notEnoughAssessmentsDescription")}
        />
      </div>
    );
  }

  const [assessmentA, assessmentB, scoringSettings] = await Promise.all([
    getAssessment(completedA.id),
    getAssessment(completedB.id),
    getScoringSettings(),
  ]);

  if (!assessmentA || !assessmentB) notFound();

  const aScore = assessmentA.score;
  const bScore = assessmentB.score;

  const visibleAQuestionIds = computeVisibleQuestionIds(
    assessmentA.questions,
    assessmentA.responses,
  );
  const visibleBQuestionIds = computeVisibleQuestionIds(
    assessmentB.questions,
    assessmentB.responses,
  );
  const aResponseMap = new Map(
    assessmentA.responses
      .filter((response) =>
        visibleAQuestionIds.has(response.assessmentQuestionId),
      )
      .map((response) => [response.assessmentQuestionId, response]),
  );
  const bResponseMap = new Map(
    assessmentB.responses
      .filter((response) =>
        visibleBQuestionIds.has(response.assessmentQuestionId),
      )
      .map((response) => [response.assessmentQuestionId, response]),
  );

  const questionPairs = alignComparisonQuestions(
    assessmentA.questions.filter((question) =>
      visibleAQuestionIds.has(question.id),
    ),
    assessmentB.questions.filter((question) =>
      visibleBQuestionIds.has(question.id),
    ),
  );

  return (
    <div className="flex flex-col gap-6">
      <Breadcrumbs
        segments={[
          { label: shellTranslations("vendors"), href: "/vendors" },
          { label: translations("breadcrumb") },
        ]}
      />
      <PageHeader
        icon={Scale}
        title={translations("title")}
        description={translations("comparisonSubtitle", {
          vendorA: vendorA.name,
          vendorB: vendorB.name,
        })}
      />

      {renderPicker(vendorAId, vendorBId)}

      <div className="grid gap-4 sm:grid-cols-2">
        <SectionCard
          title={<span dir="auto">{vendorA.name}</span>}
          actions={
            <ScoreBadge
              score={aScore}
              thresholds={scoringSettings.ragThresholds}
              size="lg"
            />
          }
        >
          <p className="text-muted-foreground text-xs">
            {translations("statusLabel", {
              title: assessmentA.title,
              status: statusTranslations.has(assessmentA.status)
                ? statusTranslations(assessmentA.status)
                : assessmentA.status.toLowerCase(),
            })}
          </p>
        </SectionCard>
        <SectionCard
          title={<span dir="auto">{vendorB.name}</span>}
          actions={
            <ScoreBadge
              score={bScore}
              thresholds={scoringSettings.ragThresholds}
              size="lg"
            />
          }
        >
          <p className="text-muted-foreground text-xs">
            {translations("statusLabel", {
              title: assessmentB.title,
              status: statusTranslations.has(assessmentB.status)
                ? statusTranslations(assessmentB.status)
                : assessmentB.status.toLowerCase(),
            })}
          </p>
        </SectionCard>
      </div>

      <SectionCard flush>
        <Table>
          <TableHeader className="bg-background sticky top-[var(--app-header-height)]">
            <TableRow className="bg-muted/50">
              <TableHead scope="col">{translations("question")}</TableHead>
              <TableHead scope="col">
                <span dir="auto">{vendorA.name}</span>
              </TableHead>
              <TableHead scope="col">
                <span dir="auto">{vendorB.name}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {questionPairs.map(({ key, left: aq, right: bq }) => {
              const text = aq?.text ?? bq?.text ?? "";
              const ar = aq ? aResponseMap.get(aq.id) : undefined;
              const br = bq ? bResponseMap.get(bq.id) : undefined;
              const aCompliant = ar?.isCompliant;
              const bCompliant = br?.isCompliant;

              const aAnswer = ar?.isNotApplicable
                ? translations("notApplicable")
                : formatResponseValue(ar?.value);
              const bAnswer = br?.isNotApplicable
                ? translations("notApplicable")
                : formatResponseValue(br?.value);

              const diff =
                aq && bq
                  ? compareResponses(
                      {
                        value: ar?.value,
                        isCompliant: ar?.isCompliant ?? null,
                        isNotApplicable: ar?.isNotApplicable ?? false,
                      },
                      {
                        value: br?.value,
                        isCompliant: br?.isCompliant ?? null,
                        isNotApplicable: br?.isNotApplicable ?? false,
                      },
                    )
                  : null;

              return (
                <TableRow
                  key={key}
                  className={compareRowToneClassName(
                    isComparisonRowChanged(diff),
                  )}
                >
                  <TableCell className="whitespace-normal">
                    <span dir="auto" className="text-muted-foreground text-xs">
                      {aq?.sectionTitle ?? bq?.sectionTitle ?? "—"}
                    </span>
                    <br />
                    <span dir="auto">{text}</span>
                    <br />
                    <Badge variant="secondary" className="text-xs">
                      {questionTypeTranslations.has(aq?.type ?? bq?.type ?? "")
                        ? questionTypeTranslations(
                            aq?.type ?? bq?.type ?? "FREE_TEXT",
                          )
                        : (aq?.type ?? bq?.type ?? "FREE_TEXT")}
                    </Badge>
                  </TableCell>
                  <TableCell className="align-top whitespace-normal">
                    {aq ? (
                      <>
                        <span
                          dir="auto"
                          className={
                            aCompliant === false
                              ? "text-[var(--rag-red-text)]"
                              : aCompliant === true
                                ? "text-[var(--rag-green-text)]"
                                : "text-muted-foreground"
                          }
                        >
                          {aAnswer}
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
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="align-top whitespace-normal">
                    {bq ? (
                      <>
                        <span
                          dir="auto"
                          className={
                            bCompliant === false
                              ? "text-[var(--rag-red-text)]"
                              : bCompliant === true
                                ? "text-[var(--rag-green-text)]"
                                : "text-muted-foreground"
                          }
                        >
                          {bAnswer}
                        </span>
                        {diff?.complianceChanged ? (
                          <Badge variant="outline" className="ms-1 text-xs">
                            {translations("changed")}
                          </Badge>
                        ) : null}
                      </>
                    ) : (
                      <span className="text-muted-foreground">—</span>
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
