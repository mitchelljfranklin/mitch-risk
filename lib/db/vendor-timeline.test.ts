import { describe, expect, it } from "vitest";

import { buildVendorTimeline } from "@/lib/db/vendor-timeline";

const DAY = 86_400_000;

function utcDay(daysFromToday: number): Date {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) +
      daysFromToday * DAY,
  );
}

describe("buildVendorTimeline", () => {
  it("merges heterogeneous events newest-first", () => {
    const timeline = buildVendorTimeline({
      vendorId: "v1",
      assessments: [
        {
          id: "a1",
          title: "Older assessment",
          status: "SENT",
          createdAt: new Date(1000),
          sentAt: null,
          submittedAt: null,
        },
        {
          id: "a2",
          title: "Newer assessment",
          status: "SUBMITTED",
          createdAt: new Date(5000),
          sentAt: new Date(6000),
          submittedAt: new Date(9000),
        },
      ],
      findings: [
        {
          id: "f1",
          title: "MFA not enforced",
          status: "REMEDIATED",
          createdAt: new Date(2000),
          resolvedAt: new Date(3000),
        },
      ],
      certifications: [
        {
          id: "c1",
          name: "SOC 2",
          issuedDate: null,
          expiresDate: null,
          createdAt: new Date(4000),
        },
      ],
    });

    const ids = timeline.map((event) => event.id);
    expect(ids[0]).toBe("assessment-submitted-a2");
    expect(ids[1]).toBe("assessment-sent-a2");
    expect(ids[2]).toBe("assessment-created-a2");
    expect(ids).toContain("cert-created-c1");
    expect(ids).not.toContain("assessment-sent-a1");
    for (let i = 1; i < timeline.length; i++) {
      expect(timeline[i]!.createdAt.getTime()).toBeLessThanOrEqual(
        timeline[i - 1]!.createdAt.getTime(),
      );
    }
  });

  it("dates the sent event at sentAt and keeps it after token revocation", () => {
    const timeline = buildVendorTimeline({
      vendorId: "v",
      assessments: [
        {
          id: "a1",
          title: "T",
          status: "SENT",
          createdAt: new Date(0),
          sentAt: new Date(5000),
          submittedAt: null,
        },
      ],
      findings: [],
      certifications: [],
    });
    const created = timeline.find((e) => e.id === "assessment-created-a1");
    const sent = timeline.find((e) => e.id === "assessment-sent-a1");
    expect(created?.createdAt.getTime()).toBe(0);
    expect(sent?.createdAt.getTime()).toBe(5000);
  });

  it("omits the sent event for an assessment that has not been sent", () => {
    const timeline = buildVendorTimeline({
      vendorId: "v",
      assessments: [
        {
          id: "a1",
          title: "Draft",
          status: "DRAFT",
          createdAt: new Date(1000),
          sentAt: null,
          submittedAt: null,
        },
      ],
      findings: [],
      certifications: [],
    });
    expect(timeline.map((event) => event.id)).toEqual([
      "assessment-created-a1",
    ]);
  });

  it("labels closed findings by their terminal state", () => {
    const base = { createdAt: new Date(0), resolvedAt: new Date(10) };
    const timeline = buildVendorTimeline({
      vendorId: "v",
      assessments: [],
      findings: [
        {
          id: "fr",
          title: "R",
          status: "REMEDIATED",
          ...base,
        },
        {
          id: "fa",
          title: "A",
          status: "RISK_ACCEPTED",
          ...base,
        },
        { id: "fo", title: "O", status: "OPEN", ...base, resolvedAt: null },
      ],
      certifications: [],
    });

    const remediated = timeline.find((e) => e.id === "finding-updated-fr")!;
    const accepted = timeline.find((e) => e.id === "finding-updated-fa")!;
    expect(remediated.action).toBe("Remediated");
    expect(accepted.action).toBe("Risk accepted");
    // OPEN findings produce only their opening event.
    expect(timeline.some((e) => e.id === "finding-updated-fo")).toBe(false);
  });

  it("falls back to createdAt when no issue date exists", () => {
    const timeline = buildVendorTimeline({
      vendorId: "v",
      assessments: [],
      findings: [],
      certifications: [
        {
          id: "c1",
          name: "ISO 27001",
          issuedDate: null,
          expiresDate: null,
          createdAt: new Date(12345),
        },
      ],
    });
    expect(timeline[0]!.createdAt.getTime()).toBe(12345);
  });

  it("includes certs expiring within thirty days and excludes older horizons", () => {
    const expiringSoon = buildVendorTimeline({
      vendorId: "v",
      assessments: [],
      findings: [],
      certifications: [
        {
          id: "c-soon",
          name: "Expires in two weeks",
          issuedDate: null,
          expiresDate: utcDay(14),
          createdAt: utcDay(-90),
        },
      ],
    });
    const expiringEvent = expiringSoon.find(
      (e) => e.id === "cert-expiring-c-soon",
    );
    expect(expiringEvent).toMatchObject({ upcoming: true });
    expect(expiringEvent?.createdAt.getTime()).not.toBe(utcDay(14).getTime());

    const farFuture = buildVendorTimeline({
      vendorId: "v",
      assessments: [],
      findings: [],
      certifications: [
        {
          id: "c-far",
          name: "Expires next year",
          issuedDate: null,
          expiresDate: utcDay(200),
          createdAt: utcDay(-90),
        },
      ],
    });
    expect(farFuture.some((e) => e.id === "cert-expiring-c-far")).toBe(false);

    // An expiry window computed on server-local time previously shifted this
    // boundary by hours for deployments west of UTC.
    const edgeOfWindow = buildVendorTimeline({
      vendorId: "v",
      assessments: [],
      findings: [],
      certifications: [
        {
          id: "c-edge",
          name: "Exactly day 30 ahead",
          issuedDate: null,
          expiresDate: utcDay(30),
          createdAt: utcDay(-90),
        },
      ],
    });
    expect(edgeOfWindow.some((e) => e.id === "cert-expiring-c-edge")).toBe(
      true,
    );

    const expiresToday = buildVendorTimeline({
      vendorId: "v",
      assessments: [],
      findings: [],
      certifications: [
        {
          id: "c-today",
          name: "Expires today",
          issuedDate: null,
          expiresDate: utcDay(0),
          createdAt: utcDay(-90),
        },
      ],
    });
    expect(expiresToday.some((e) => e.id === "cert-expiring-c-today")).toBe(
      true,
    );
  });

  it("uses the injected translator and date formatter", () => {
    const translate = (
      key: string,
      values?: Record<string, string | number>,
    ) => {
      if (key === "certificationExpiringDescription") {
        return `${values?.name} caduca ${values?.date}`;
      }
      return `translated:${key}`;
    };
    const timeline = buildVendorTimeline(
      {
        vendorId: "v",
        assessments: [],
        findings: [],
        certifications: [
          {
            id: "c1",
            name: "ISO 27001",
            issuedDate: null,
            expiresDate: utcDay(10),
            createdAt: utcDay(-90),
          },
        ],
      },
      {
        translate,
        formatDate: () => "formatted-date",
      },
    );

    const expiring = timeline.find((event) => event.id === "cert-expiring-c1");
    expect(expiring?.action).toBe("translated:certificationExpiring");
    expect(expiring?.description).toBe("ISO 27001 caduca formatted-date");
  });
});
