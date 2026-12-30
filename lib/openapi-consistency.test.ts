import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { AUDIT_ACTIONS } from "@/lib/db/audit";

const root = process.cwd();

function readSpec(file: string) {
  return readFileSync(path.join(root, file), "utf8");
}

function routeFileForPath(apiPath: string): string {
  const segments = apiPath
    .split("/")
    .filter(Boolean)
    .map((segment) => {
      if (segment.startsWith("{") && segment.endsWith("}")) {
        return `[${segment.slice(1, -1)}]`;
      }
      return segment;
    });
  return path.join(root, "app", "api", ...segments, "route.ts");
}

function resolvePointer(spec: Record<string, unknown>, reference: string) {
  const pointerParts = reference.replace(/^#\//, "").split("/");
  let current: unknown = spec;
  for (const part of pointerParts) {
    if (!current || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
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
    expect(spec.paths["/cron/run"].get.description).toContain(
      "failed escalations can be retried manually",
    );
    expect(spec.paths["/attachments/{attachmentId}"].get.description).toContain(
      "vendors:view or vendors:edit",
    );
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
    expect(spec.components.schemas.DashboardSummary.description).toContain(
      "available with vendors:view",
    );
    expect(spec.components.schemas.DashboardSummary.description).toContain(
      "lacks assessments:view",
    );
    expect(
      spec.components.schemas.DashboardSummary.properties.vendors.description,
    ).toContain("lastAssessedAt");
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
        ).toEqual({
          $ref: "#/components/responses/InternalError",
        });
      }
    }
    expect(
      spec.paths["/v1/frameworks/{frameworkId}"].get.responses["400"],
    ).toEqual({
      $ref: "#/components/responses/BadRequest",
    });
    expect(
      spec.paths["/v1/frameworks/{frameworkId}"].get.description,
    ).toContain("200 characters");
    expect(spec.paths["/v1/audit"].get.description).toContain("per key prefix");
    expect(spec.paths["/v1/audit"].get.description).toContain("per-IP+prefix");
    expect(
      spec.paths["/trust/subprocessors/{id}/image"].get.responses["429"],
    ).toEqual({
      $ref: "#/components/responses/TooManyRequests",
    });
    expect(
      spec.paths["/v1/audit"].get.parameters.find(
        (parameter: { name: string }) => parameter.name === "action",
      ).schema.enum,
    ).toEqual(Object.values(AUDIT_ACTIONS));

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

  it("maps every documented operation to an exported route handler", () => {
    const spec = JSON.parse(readSpec("lib/openapi.json"));
    const seenOperationIds = new Set<string>();
    for (const [pathKey, pathItem] of Object.entries(spec.paths) as [
      string,
      Record<string, Record<string, unknown>>,
    ][]) {
      const routeFile = routeFileForPath(pathKey);
      const routeSource = readFileSync(routeFile, "utf8");
      for (const [method, operation] of Object.entries(pathItem)) {
        if (!operation || typeof operation !== "object") continue;
        expect(operation.summary, `${method} ${pathKey} summary`).toBeTruthy();
        expect(
          operation.description,
          `${method} ${pathKey} description`,
        ).toBeTruthy();
        expect(
          operation.operationId,
          `${method} ${pathKey} operationId`,
        ).toBeTruthy();
        const operationId = String(operation.operationId);
        expect(
          seenOperationIds.has(operationId),
          `duplicate operationId ${operationId}`,
        ).toBe(false);
        seenOperationIds.add(operationId);
        expect(
          routeSource,
          `${method.toUpperCase()} ${pathKey} not exported by ${routeFile}`,
        ).toMatch(
          new RegExp(`export (?:async )?function ${method.toUpperCase()}\\b`),
        );
      }
    }
  });

  it("resolves every response reference and documents a schema for non-empty responses", () => {
    const spec = JSON.parse(readSpec("lib/openapi.json"));
    for (const [pathKey, pathItem] of Object.entries(spec.paths) as [
      string,
      Record<string, { responses?: Record<string, Record<string, unknown>> }>,
    ][]) {
      for (const [method, operation] of Object.entries(pathItem)) {
        if (!operation?.responses) continue;
        for (const [status, response] of Object.entries(operation.responses)) {
          const resolved =
            typeof response.$ref === "string"
              ? resolvePointer(spec, response.$ref)
              : response;
          expect(
            resolved,
            `${method.toUpperCase()} ${pathKey} ${status} broken response ref`,
          ).toBeDefined();
          if (status === "204") continue;
          const content = (
            resolved as { content?: Record<string, { schema?: unknown }> }
          ).content;
          expect(
            content,
            `${method.toUpperCase()} ${pathKey} ${status} missing content`,
          ).toBeDefined();
          for (const [mediaType, media] of Object.entries(content ?? {})) {
            expect(
              media.schema,
              `${method.toUpperCase()} ${pathKey} ${status} ${mediaType} missing schema`,
            ).toBeDefined();
            if (
              media.schema &&
              typeof media.schema === "object" &&
              "$ref" in media.schema
            ) {
              const nestedRef = (media.schema as { $ref: string }).$ref;
              expect(
                resolvePointer(spec, nestedRef),
                `${method.toUpperCase()} ${pathKey} ${status} broken schema ref ${nestedRef}`,
              ).toBeDefined();
            }
          }
        }
      }
    }
  });
});
