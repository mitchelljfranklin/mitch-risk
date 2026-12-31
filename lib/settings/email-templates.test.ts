import { describe, expect, it } from "vitest";

import {
  EMAIL_TEMPLATE_DEFINITIONS,
  EMAIL_TEMPLATE_GROUPS,
  SAMPLE_EMAIL_TOKEN_VALUES,
  applySampleEmailTemplateData,
  buildSampleEmailTokens,
  getEmailTemplateDefaults,
  getEmailTemplateDefinition,
  insertEmailTokenAtSelection,
  replaceEmailTemplateTokens,
  type EmailTemplateDefinition,
} from "@/lib/settings/email-templates";

const TOKEN_PATTERN = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;

function tokensIn(value: string): string[] {
  return [
    ...new Set([...value.matchAll(TOKEN_PATTERN)].map((m) => m[1])),
  ].sort();
}

function allDefaultTokenUses(
  definition: EmailTemplateDefinition,
): Record<string, string> {
  const defaults = getEmailTemplateDefaults();
  return {
    subject: String(defaults[definition.subjectField]),
    body: String(defaults[definition.bodyField]),
  };
}

describe("email template definitions", () => {
  it("covers all template types with unique keys", () => {
    expect(EMAIL_TEMPLATE_DEFINITIONS).toHaveLength(8);
    const types = EMAIL_TEMPLATE_DEFINITIONS.map(
      (definition) => definition.type,
    );
    expect(new Set(types).size).toBe(types.length);
  });

  it("maps every definition to real schema fields with defaults", () => {
    const defaults = getEmailTemplateDefaults();
    for (const definition of EMAIL_TEMPLATE_DEFINITIONS) {
      expect(typeof defaults[definition.subjectField]).toBe("string");
      expect(defaults[definition.subjectField].length).toBeGreaterThan(0);
      expect(typeof defaults[definition.bodyField]).toBe("string");
      expect(defaults[definition.bodyField].length).toBeGreaterThan(0);
    }
  });

  it("places every definition in a known group", () => {
    for (const definition of EMAIL_TEMPLATE_DEFINITIONS) {
      expect(EMAIL_TEMPLATE_GROUPS).toContain(definition.group);
    }
  });

  it("lists tokens that cover every token used by its default subject and body", () => {
    for (const definition of EMAIL_TEMPLATE_DEFINITIONS) {
      const usedTokens = Object.values(allDefaultTokenUses(definition)).flatMap(
        tokensIn,
      );
      for (const token of usedTokens) {
        expect(definition.tokens, `${definition.type} tokens`).toContain(token);
      }
    }
  });

  it("provides a sample value for every token a template exposes", () => {
    const sampleTokens = buildSampleEmailTokens();
    for (const definition of EMAIL_TEMPLATE_DEFINITIONS) {
      for (const token of definition.tokens) {
        expect(
          sampleTokens[token],
          `${definition.type}.${token}`,
        ).toBeDefined();
        expect(sampleTokens[token].length).toBeGreaterThan(0);
      }
    }
  });

  it("resolves a known template type and rejects an unknown one", () => {
    expect(getEmailTemplateDefinition("invite")?.subjectField).toBe(
      "inviteSubject",
    );
    expect(getEmailTemplateDefinition("does-not-exist")).toBeUndefined();
  });
});

describe("email template token helpers", () => {
  it("replaces known tokens, including whitespace variants, and preserves unknown tokens", () => {
    expect(
      replaceEmailTemplateTokens(
        "Hi {{ vendorName }}, {{unknown}} stays and {{appName}} signs.",
        { vendorName: "Acme", appName: "Mitch‑Risk" },
      ),
    ).toBe("Hi Acme, {{unknown}} stays and Mitch‑Risk signs.");
  });

  it("builds sample tokens with fixed-offset dates and supports overrides", () => {
    const now = new Date("2027-01-15T12:00:00.000Z");
    const sample = buildSampleEmailTokens({ vendorName: "Globex" }, now);
    expect(sample.vendorName).toBe("Globex");
    expect(sample.dueDate).toBe("2027-02-14");
    expect(sample.expiresDate).toBe("2027-03-16");
    expect(sample).toMatchObject({
      ...SAMPLE_EMAIL_TOKEN_VALUES,
      vendorName: "Globex",
    });
  });

  it("applies sample token data to template text", () => {
    const now = new Date("2027-01-15T12:00:00.000Z");
    expect(
      applySampleEmailTemplateData(
        "{{vendorName}}: {{assessmentTitle}} due {{dueDate}}",
        { assessmentTitle: "Quarterly review" },
        now,
      ),
    ).toBe("Acme Logistics: Quarterly review due 2027-02-14");
  });

  it("inserts a token at the current selection and returns the new cursor", () => {
    expect(
      insertEmailTokenAtSelection("Hello world", "vendorName", 6, 11),
    ).toEqual({
      value: "Hello {{vendorName}}",
      cursor: 20,
    });
    expect(insertEmailTokenAtSelection("Hello", "appName", 99, 99)).toEqual({
      value: "Hello{{appName}}",
      cursor: 16,
    });
    expect(insertEmailTokenAtSelection("Hello", "appName", -3, -1)).toEqual({
      value: "{{appName}}Hello",
      cursor: 11,
    });
  });
});
