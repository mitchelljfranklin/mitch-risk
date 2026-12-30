import { describe, expect, it } from "vitest";

import { toVendorRows } from "./vendor-rows";

describe("toVendorRows", () => {
  it("maps list rows and defaults missing tags and dates", () => {
    const rows = toVendorRows([
      {
        id: "vendor-1",
        name: "Acme",
        contactEmail: "security@acme.example",
        tier: "HIGH",
        overallScore: 71,
        tags: ["cloud", "payments"],
        lastAssessedAt: new Date("2026-02-03T00:00:00.000Z"),
        _count: { assessments: 4 },
      },
      {
        id: "vendor-2",
        name: "Globex",
        contactEmail: "security@globex.example",
        tier: null,
        overallScore: null,
        tags: null,
        lastAssessedAt: null,
        _count: { assessments: 0 },
      },
    ]);

    expect(rows[0]).toEqual({
      id: "vendor-1",
      name: "Acme",
      contactEmail: "security@acme.example",
      tier: "HIGH",
      overallScore: 71,
      tags: ["cloud", "payments"],
      lastAssessedAt: "2026-02-03T00:00:00.000Z",
      assessmentCount: 4,
    });
    expect(rows[1]).toEqual({
      id: "vendor-2",
      name: "Globex",
      contactEmail: "security@globex.example",
      tier: null,
      overallScore: null,
      tags: [],
      lastAssessedAt: null,
      assessmentCount: 0,
    });
  });

  it("hides assessment-derived fields when the caller cannot view assessments", () => {
    const [row] = toVendorRows(
      [
        {
          id: "vendor-1",
          name: "Acme",
          contactEmail: "security@acme.example",
          tier: "HIGH",
          overallScore: 71,
          tags: ["cloud"],
          lastAssessedAt: new Date("2026-02-03T00:00:00.000Z"),
          _count: { assessments: 4 },
        },
      ],
      false,
    );
    expect(row).toEqual({
      id: "vendor-1",
      name: "Acme",
      contactEmail: "security@acme.example",
      tier: "HIGH",
      overallScore: null,
      tags: ["cloud"],
      lastAssessedAt: null,
      assessmentCount: 0,
    });
  });
});
