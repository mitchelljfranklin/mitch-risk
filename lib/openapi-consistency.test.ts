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

  it("documents generic 500 responses and clearing forms accepted by vendor routes", () => {
    const spec = JSON.parse(readSpec("lib/openapi.json"));
    expect(spec.components.responses.InternalError).toBeDefined();
    const paths = spec.paths as Record<
      string,
      Record<string, { responses?: Record<string, unknown> }>
    >;
    for (const [pathKey, pathItem] of Object.entries(paths)) {
      for (const [method, operation] of Object.entries(pathItem)) {
        if (!operation || typeof operation !== "object") continue;
        expect(
          operation.responses,
          `${method.toUpperCase()} ${pathKey} missing responses`,
        ).toBeDefined();
        expect(
          operation.responses?.["500"],
          `${method.toUpperCase()} ${pathKey} missing 500 response`,
        ).toBeDefined();
      }
    }

    for (const schemaName of ["VendorUpdate", "VendorImport"]) {
      const properties = spec.components.schemas[schemaName].properties;
      for (const field of [
        "tier",
        "dataSensitivity",
        "contractValue",
        "geographicRisk",
      ]) {
        expect(properties[field].enum).toContain("");
        expect(properties[field].nullable).toBe(true);
      }
      for (const field of [
        "contactName",
        "website",
        "notes",
        "serviceDescription",
        "contractRenewalDate",
        "ownerId",
      ]) {
        expect(properties[field].nullable).toBe(true);
      }
    }
    expect(
      spec.components.schemas.VendorImport.properties.externalId.nullable,
    ).toBe(true);
    expect(spec.components.schemas.VendorImport.properties.tags.nullable).toBe(
      true,
    );
    expect(
      spec.components.schemas.TemplateExport.properties.sections.items
        .properties.questions.items.properties.options.nullable,
    ).toBe(true);
    expect(
      spec.paths["/v1/vendors"].get.parameters.find(
        (parameter: { name: string }) => parameter.name === "query",
      ).description,
    ).toContain("exact tag match");
    expect(
      spec.components.schemas.VendorUpdate.properties.notes.maxLength,
    ).toBe(5000);
    expect(spec.components.schemas.VendorUpdate.properties.tags.maxItems).toBe(
      50,
    );
    expect(
      spec.components.schemas.VendorImport.properties.tags.items.maxLength,
    ).toBe(100);
    expect(
      spec.components.schemas.FindingStatusUpdate.properties.resolutionNote
        .maxLength,
    ).toBe(2000);
    expect(
      spec.paths["/v1/frameworks/{frameworkId}"].get.parameters.find(
        (parameter: { name: string }) => parameter.name === "search",
      ).schema.maxLength,
    ).toBe(200);
  });
});
