export type FrameworkPortfolioFrameworkInput = {
  id: string;
  name: string;
  version: string;
};

export type FrameworkPortfolioControlInput = {
  id: string;
  frameworkId: string;
  code: string;
  title: string;
  domain: string;
};

export type FrameworkPortfolioAssessmentInput = {
  vendorId: string;
  questions: {
    controlIds: string[];
    response: {
      isCompliant: boolean | null;
      isNotApplicable: boolean;
    } | null;
  }[];
};

export type FrameworkControlCompliance = {
  id: string;
  code: string;
  title: string;
  domain: string;
  mapped: boolean;
  compliantVendorCount: number;
  nonCompliantVendorCount: number;
  assessedVendorCount: number;
  ratio: number | null;
};

export type FrameworkDomainCompliance = {
  domain: string;
  controlCount: number;
  mappedControlCount: number;
  gapControlCount: number;
  assessedControlCount: number;
  compliantCount: number;
  nonCompliantCount: number;
  ratio: number | null;
  controls: FrameworkControlCompliance[];
};

export {
  selectLatestAssessmentPerVendor,
  type LatestAssessmentCandidate,
} from "@/lib/latest-assessment";

export type FrameworkPortfolioSummary = {
  frameworkId: string;
  frameworkName: string;
  frameworkVersion: string;
  totalControlCount: number;
  mappedControlCount: number;
  gapControlCount: number;
  assessedControlCount: number;
  compliantCount: number;
  nonCompliantCount: number;
  ratio: number | null;
  domains: FrameworkDomainCompliance[];
};

function aggregateControlCompliance(
  control: FrameworkPortfolioControlInput,
  mapped: boolean,
  vendorCompliance: Map<string, Map<string, "compliant" | "nonCompliant">>,
): FrameworkControlCompliance {
  let compliantVendorCount = 0;
  let nonCompliantVendorCount = 0;
  const vendorResults = mapped ? vendorCompliance.get(control.id) : undefined;
  if (vendorResults) {
    for (const result of vendorResults.values()) {
      if (result === "compliant") compliantVendorCount += 1;
      else nonCompliantVendorCount += 1;
    }
  }
  const assessedVendorCount = compliantVendorCount + nonCompliantVendorCount;
  return {
    id: control.id,
    code: control.code,
    title: control.title,
    domain: control.domain,
    mapped,
    compliantVendorCount,
    nonCompliantVendorCount,
    assessedVendorCount,
    ratio:
      assessedVendorCount > 0
        ? compliantVendorCount / assessedVendorCount
        : null,
  };
}

export function aggregateFrameworkPortfolioCompliance(
  frameworks: readonly FrameworkPortfolioFrameworkInput[],
  controls: readonly FrameworkPortfolioControlInput[],
  mappedControlIds: ReadonlySet<string>,
  latestAssessments: readonly FrameworkPortfolioAssessmentInput[],
): FrameworkPortfolioSummary[] {
  const vendorCompliance = new Map<
    string,
    Map<string, "compliant" | "nonCompliant">
  >();

  for (const assessment of latestAssessments) {
    for (const question of assessment.questions) {
      const response = question.response;
      if (
        !response ||
        response.isNotApplicable ||
        response.isCompliant === null
      ) {
        continue;
      }
      for (const controlId of question.controlIds) {
        let controlResults = vendorCompliance.get(controlId);
        if (!controlResults) {
          controlResults = new Map();
          vendorCompliance.set(controlId, controlResults);
        }
        const existing = controlResults.get(assessment.vendorId);
        if (response.isCompliant === false) {
          controlResults.set(assessment.vendorId, "nonCompliant");
        } else if (existing !== "nonCompliant") {
          controlResults.set(assessment.vendorId, "compliant");
        }
      }
    }
  }

  const controlsByFramework = new Map<
    string,
    FrameworkPortfolioControlInput[]
  >();
  for (const control of controls) {
    const list = controlsByFramework.get(control.frameworkId) ?? [];
    list.push(control);
    controlsByFramework.set(control.frameworkId, list);
  }

  return frameworks.map((framework) => {
    const frameworkControls = [...(controlsByFramework.get(framework.id) ?? [])]
      .sort(
        (first, second) =>
          first.domain.localeCompare(second.domain) ||
          first.code.localeCompare(second.code),
      )
      .map((control) =>
        aggregateControlCompliance(
          control,
          mappedControlIds.has(control.id),
          vendorCompliance,
        ),
      );

    const controlsByDomain = new Map<string, FrameworkControlCompliance[]>();
    for (const control of frameworkControls) {
      const list = controlsByDomain.get(control.domain) ?? [];
      list.push(control);
      controlsByDomain.set(control.domain, list);
    }

    const domains: FrameworkDomainCompliance[] = [...controlsByDomain.entries()]
      .sort(([first], [second]) => first.localeCompare(second))
      .map(([domain, domainControls]) => {
        const compliantCount = domainControls.reduce(
          (sum, control) => sum + control.compliantVendorCount,
          0,
        );
        const nonCompliantCount = domainControls.reduce(
          (sum, control) => sum + control.nonCompliantVendorCount,
          0,
        );
        const assessedTotal = compliantCount + nonCompliantCount;
        const mappedControlCount = domainControls.filter(
          (control) => control.mapped,
        ).length;
        return {
          domain,
          controlCount: domainControls.length,
          mappedControlCount,
          gapControlCount: domainControls.length - mappedControlCount,
          assessedControlCount: domainControls.filter(
            (control) => control.assessedVendorCount > 0,
          ).length,
          compliantCount,
          nonCompliantCount,
          ratio: assessedTotal > 0 ? compliantCount / assessedTotal : null,
          controls: domainControls,
        };
      });

    const compliantCount = domains.reduce(
      (sum, domain) => sum + domain.compliantCount,
      0,
    );
    const nonCompliantCount = domains.reduce(
      (sum, domain) => sum + domain.nonCompliantCount,
      0,
    );
    const assessedTotal = compliantCount + nonCompliantCount;
    const mappedControlCount = frameworkControls.filter(
      (control) => control.mapped,
    ).length;

    return {
      frameworkId: framework.id,
      frameworkName: framework.name,
      frameworkVersion: framework.version,
      totalControlCount: frameworkControls.length,
      mappedControlCount,
      gapControlCount: frameworkControls.length - mappedControlCount,
      assessedControlCount: frameworkControls.filter(
        (control) => control.assessedVendorCount > 0,
      ).length,
      compliantCount,
      nonCompliantCount,
      ratio: assessedTotal > 0 ? compliantCount / assessedTotal : null,
      domains,
    };
  });
}
