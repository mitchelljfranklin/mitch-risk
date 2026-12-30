import { describe, expect, it } from "vitest";

import { buildVendorExportCsv } from "@/lib/vendor-export";

const now = new Date("2026-06-01T00:00:00Z");

function baseVendor() {
  return {
    id: "vendor-1",
    name: "Acme, Inc",
    externalId: "EXT-1",
    contactName: "Dana",
    contactEmail: "dana@example.test",
    tier: "HIGH",
    website: "https://acme.example.test",
    notes: 'Line one\n"quoted"',
    serviceDescription: "Cloud hosting",
    dataSensitivity: "CONFIDENTIAL",
    contractRenewalDate: new Date("2027-01-02T00:00:00Z"),
    contractValue: "HIGH",
    geographicRisk: "MEDIUM",
    overallScore: 0.8,
    lastAssessedAt: new Date("2026-05-01T00:00:00Z"),
    tags: ["critical", "cloud"],
    owner: { name: "Sam Owner" },
    certifications: [
      {
        name: "SOC 2 Type II",
        issuer: "Auditor",
        issuedDate: new Date("2025-01-01T00:00:00Z"),
        expiresDate: new Date("2027-01-01T00:00:00Z"),
        notes: "Coverage through Q4",
      },
    ],
    assessments: [
      {
        id: "a1",
        title: "Annual review",
        status: "COMPLETED",
        score: 0.8,
        submittedAt: new Date("2026-05-01T00:00:00Z"),
        dueDate: new Date("2026-05-01T00:00:00Z"),
        recurrence: "ANNUAL",
        nextRunAt: new Date("2026-07-15T00:00:00Z"),
        template: { name: "ISO 27001", version: 2 },
      },
      {
        id: "a2",
        title: "Refresh",
        status: "SENT",
        score: null,
        submittedAt: null,
        dueDate: new Date("2026-06-20T00:00:00Z"),
        recurrence: "NONE",
        nextRunAt: null,
        template: null,
      },
    ],
    responsibilityActions: [
      {
        controlCode: "CC6.1",
        controlTitle: "Logical access",
        frameworkName: "SOC 2",
        status: "COMPLETED",
        assignedTo: { name: "Alex" },
        notes: "Done",
        completedAt: new Date("2026-04-01T00:00:00Z"),
      },
      {
        controlCode: "CC7.2",
        controlTitle: "Monitoring",
        frameworkName: "SOC 2",
        status: "PENDING",
        assignedTo: null,
        notes: null,
        completedAt: null,
      },
    ],
  };
}

function baseProfile() {
  return {
    overallScore: 0.8,
    lastAssessedAt: new Date("2026-05-01T00:00:00Z"),
    history: [],
    trend: "up" as const,
    domainBreakdown: [],
    frameworkCompliance: [
      {
        frameworkId: "f1",
        frameworkName: "ISO 27001",
        frameworkVersion: "2022",
        mappedControlCount: 2,
        domains: [
          {
            domain: "A.5 Organizational",
            complianceRatio: 0.75,
            controlCount: 4,
          },
        ],
      },
    ],
  };
}

function baseFindings() {
  return [
    {
      id: "finding-1",
      title: "MFA not enforced",
      description: "Description",
      severity: "CRITICAL" as const,
      status: "OPEN" as const,
      controlCodes: ["A.5.17"],
      resolutionNote: null,
      resolvedByName: null,
      createdAt: new Date("2026-05-02T00:00:00Z"),
      resolvedAt: null,
      assessmentId: "a1",
      assessmentTitle: "Annual review",
      vendorId: "vendor-1",
      vendorName: "Acme, Inc",
      expectedAnswer: null,
      openDays: 10,
    },
    {
      id: "finding-2",
      title: "Backup restore untested",
      description: "Description",
      severity: "HIGH" as const,
      status: "REMEDIATED" as const,
      controlCodes: [],
      resolutionNote: "Restore test completed",
      resolvedByName: "Alex",
      createdAt: new Date("2026-05-03T00:00:00Z"),
      resolvedAt: new Date("2026-05-10T00:00:00Z"),
      assessmentId: "a1",
      assessmentTitle: "Annual review",
      vendorId: "vendor-1",
      vendorName: "Acme, Inc",
      expectedAnswer: null,
      openDays: 0,
    },
  ];
}

const thresholds = { green: 0.85, amber: 0.6 };

describe("buildVendorExportCsv", () => {
  it("includes the risk summary, responsibility progress, and all sections", () => {
    const csv = buildVendorExportCsv({
      vendor: baseVendor(),
      profile: baseProfile(),
      findings: baseFindings(),
      thresholds,
      includeAssessmentData: true,
      now,
    });
    expect(csv.startsWith("\uFEFF")).toBe(true);
    const body = csv.slice(1);

    expect(body).toContain('Vendor:,"Acme, Inc"');
    expect(body).toContain('Tier:,"High"');
    expect(body).toContain('Inherent risk:,"High (75%)"');
    expect(body).toContain('Residual band:,"Amber"');
    expect(body).toContain('Trend:,"Trending up"');
    expect(body).toContain('Next review:,"2026-06-20"');
    expect(body).toContain('Open findings:,"1 (1 critical, 0 high)"');
    expect(body).toContain("Responsibility Compliance:,50% (1/2)");
    expect(body).toContain('Contract value:,"High"');
    expect(body).toContain('Geographic risk:,"Medium"');
    expect(body).toContain("Assessments\n");
    expect(body).toContain(
      '"Annual review","COMPLETED",80%,"2026-05-01","2026-05-01","Annual","2026-07-15","ISO 27001 v2"',
    );
    expect(body).toContain("Certifications\n");
    expect(body).toContain(
      '"SOC 2 Type II","Auditor","2025-01-01","2027-01-01","Valid","Coverage through Q4"',
    );
    expect(body).toContain("Customer Responsibility\n");
    expect(body).toContain("Framework Coverage\n");
    expect(body).toContain('"ISO 27001","2022","A.5 Organizational",4,"75%"');
    expect(body).toContain("Findings\n");
    expect(body).toContain(
      '"Annual review","MFA not enforced","Critical","Open","A.5.17","2026-05-02","",""',
    );
    expect(body).toContain(
      '"Annual review","Backup restore untested","High","Remediated","","2026-05-03","2026-05-10","Restore test completed"',
    );
  });

  it("uses configured RAG thresholds for the residual band", () => {
    const custom = buildVendorExportCsv({
      vendor: baseVendor(),
      profile: baseProfile(),
      findings: [],
      thresholds: { green: 0.8, amber: 0.7 },
      includeAssessmentData: true,
      now,
    });
    expect(custom).toContain('Residual band:,"Green"');
  });

  it("omits assessment and finding data when assessments:view is absent", () => {
    const csv = buildVendorExportCsv({
      vendor: baseVendor(),
      profile: baseProfile(),
      findings: baseFindings(),
      thresholds,
      includeAssessmentData: false,
      now,
    });
    const body = csv.slice(1);
    expect(body).toContain('Vendor:,"Acme, Inc"');
    expect(body).toContain('Inherent risk:,"High (75%)"');
    expect(body).toContain("Responsibility Compliance:,50% (1/2)");
    expect(body).toContain("Certifications\n");
    expect(body).toContain("Customer Responsibility\n");
    expect(body).not.toContain("Overall Score:,");
    expect(body).not.toContain("Residual band:,");
    expect(body).not.toContain("Last assessed:,");
    expect(body).not.toContain("Trend:,");
    expect(body).not.toContain("Next review:,");
    expect(body).not.toContain("Open findings:,");
    expect(body).not.toContain("Assessments\n");
    expect(body).not.toContain("Framework Coverage\n");
    expect(body).not.toContain("Findings\n");
  });

  it("uses the injected clock for certification expiry status and next review recurrence", () => {
    const vendor = {
      ...baseVendor(),
      certifications: [
        {
          name: "Expired Cert",
          issuer: "Auditor",
          issuedDate: new Date("2024-01-01T00:00:00Z"),
          expiresDate: new Date("2026-05-31T00:00:00Z"),
          notes: null,
        },
        {
          name: "Expiring Cert",
          issuer: "Auditor",
          issuedDate: new Date("2025-01-01T00:00:00Z"),
          expiresDate: new Date("2026-06-15T00:00:00Z"),
          notes: "Renewal in progress",
        },
      ],
      assessments: [
        {
          ...baseVendor().assessments[0],
          dueDate: new Date("2026-06-20T00:00:00Z"),
          recurrence: "ANNUAL",
          nextRunAt: new Date("2026-06-10T00:00:00Z"),
        },
      ],
    };
    const csv = buildVendorExportCsv({
      vendor,
      profile: baseProfile(),
      findings: [],
      thresholds,
      includeAssessmentData: true,
      now,
    });
    expect(csv).toContain('Next review:,"2026-06-10"');
    expect(csv).toContain(
      '"Annual review","COMPLETED",80%,"2026-05-01","2026-06-20","Annual","2026-06-10"',
    );
    expect(csv).toContain(
      '"Expired Cert","Auditor","2024-01-01","2026-05-31","Expired",""',
    );
    expect(csv).toContain(
      '"Expiring Cert","Auditor","2025-01-01","2026-06-15","Expiring soon","Renewal in progress"',
    );
  });

  it("maps the critical tier to a readable label", () => {
    const csv = buildVendorExportCsv({
      vendor: { ...baseVendor(), tier: "CRITICAL" },
      profile: null,
      findings: [],
      thresholds,
      includeAssessmentData: false,
      now,
    });
    expect(csv).toContain('Tier:,"Critical"');
  });

  it("escapes notes and counts not-applicable responsibilities", () => {
    const vendor = {
      ...baseVendor(),
      tier: "CUSTOM" as string,
      contractValue: "UNKNOWN" as string,
      geographicRisk: "FUTURE" as string,
      notes: 'Line one\n"quoted",comma',
      responsibilityActions: [
        {
          ...baseVendor().responsibilityActions[0],
          status: "NOT_APPLICABLE",
        },
        baseVendor().responsibilityActions[1],
      ],
    };
    const csv = buildVendorExportCsv({
      vendor,
      profile: null,
      findings: [],
      thresholds,
      includeAssessmentData: false,
      now,
    });
    expect(csv).toContain('Notes:,"Line one\n""quoted"",comma"');
    expect(csv).toContain('Tier:,"CUSTOM"');
    expect(csv).toContain('Contract value:,"UNKNOWN"');
    expect(csv).toContain('Geographic risk:,"FUTURE"');
    expect(csv).toContain("Responsibility Compliance:,50% (1/2)");
    expect(csv).toContain('"N/A"');
  });

  it("handles vendors without scores, assessments, findings, or profile data", () => {
    const csv = buildVendorExportCsv({
      vendor: {
        ...baseVendor(),
        overallScore: null,
        lastAssessedAt: null,
        tier: null,
        dataSensitivity: null,
        certifications: [],
        assessments: [],
        responsibilityActions: [],
      },
      profile: null,
      findings: [],
      thresholds,
      includeAssessmentData: true,
      now,
    });
    const body = csv.slice(1);
    expect(body).toContain("Overall Score:,\n");
    expect(body).toContain('Inherent risk:,"Medium (50%)"');
    expect(body).toContain('Residual band:,""');
    expect(body).toContain('Trend:,""');
    expect(body).toContain('Next review:,""');
    expect(body).toContain('Open findings:,"0"');
    expect(body).toContain("Responsibility Compliance:, (0/0)");
    expect(body).toContain("Certifications\n");
    expect(body).toContain("Framework Coverage\n");
    expect(body).toContain("Findings\n");
  });
});
