import { describe, expect, it } from "vitest";

import { buildVendorTableColumns } from "./vendors-table";

const listTranslations = (key: string) => key;
const commonTranslations = Object.assign((key: string) => key, {
  has: (_key: string) => false,
});
const thresholds = { green: 0.85, amber: 0.6 };

describe("buildVendorTableColumns", () => {
  it("hides assessment-derived columns without assessments:view", () => {
    const columns = buildVendorTableColumns({
      listTranslations,
      commonTranslations,
      thresholds,
      showAssessmentData: false,
      backParam: "",
    });
    expect(columns.map((column) => column.id)).toEqual(["name", "tier"]);
  });

  it("includes the score column with assessments:view", () => {
    const columns = buildVendorTableColumns({
      listTranslations,
      commonTranslations,
      thresholds,
      showAssessmentData: true,
      backParam: "",
    });
    expect(columns.map((column) => column.id)).toEqual([
      "name",
      "tier",
      "score",
    ]);
  });
});
