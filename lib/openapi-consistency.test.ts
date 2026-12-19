import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const root = process.cwd();

function readSpec(file: string) {
  return readFileSync(path.join(root, file), "utf8");
}

describe("OpenAPI specification consistency", () => {
  it("keeps the canonical spec and docs mirror byte-identical", () => {
    expect(readSpec("docs/public/openapi.json")).toBe(
      readSpec("lib/openapi.json"),
    );
  });

  it("documents current assessment detail, cron, and permission contracts", () => {
    const spec = JSON.parse(readSpec("lib/openapi.json"));
    const detail = spec.components.schemas.AssessmentDetail;
    expect(detail.properties.comments.items.properties.visibility.enum).toEqual(
      ["INTERNAL", "VENDOR"],
    );
    expect(
      detail.properties.questions.items.properties.response.properties
        .isCompliant.nullable,
    ).toBe(true);
    expect(detail.properties.evidence.type).toBe("array");
    expect(spec.paths["/cron/run"].get.security).toEqual([]);
    expect(
      spec.paths["/cron/run"].get.responses["200"].content["application/json"]
        .schema.properties.updateChecked.type,
    ).toBe("boolean");
    expect(
      spec.paths["/v1/vendors/{vendorId}/assessments"].get.description,
    ).toContain("assessments:view");
    expect(
      spec.paths["/vendors/{vendorId}/frameworks/{frameworkId}/report"].get
        .description,
    ).toContain("assessments:view");
    expect(spec.paths["/v1/dashboard"].get.description).toContain(
      "assessments:view",
    );
    expect(
      spec.components.schemas.ControlSummary.properties.isSharedResponsibility
        .type,
    ).toBe("boolean");
  });
});
