import { describe, expect, it } from "vitest";

import {
  CREATE_MENU_ACTIONS,
  getVisibleCreateMenuActions,
} from "@/lib/create-menu-actions";
import { ALL_PERMISSIONS, PERMISSIONS } from "@/lib/permissions";

function visibleKeys(permissions: string[]): string[] {
  return getVisibleCreateMenuActions(permissions).map((action) => action.key);
}

describe("getVisibleCreateMenuActions", () => {
  it("shows every create action to a full-permission role", () => {
    expect(visibleKeys([...ALL_PERMISSIONS])).toEqual(
      CREATE_MENU_ACTIONS.map((action) => action.key),
    );
  });

  it("hides every action from a read-only role", () => {
    expect(
      visibleKeys([
        PERMISSIONS.VENDORS_VIEW,
        PERMISSIONS.ASSESSMENTS_VIEW,
        PERMISSIONS.TEMPLATES_VIEW,
      ]),
    ).toEqual([]);
  });

  it("requires vendors:view for a new assessment and edit for a self-assessment", () => {
    expect(visibleKeys([PERMISSIONS.ASSESSMENTS_CREATE])).toEqual([]);
    expect(
      visibleKeys([PERMISSIONS.ASSESSMENTS_CREATE, PERMISSIONS.VENDORS_VIEW]),
    ).toEqual(["assessment"]);
    expect(
      visibleKeys([
        PERMISSIONS.ASSESSMENTS_CREATE,
        PERMISSIONS.ASSESSMENTS_EDIT,
      ]),
    ).toEqual(["selfAssessment"]);
  });

  it("shows vendor and template creation only with their create permissions", () => {
    expect(visibleKeys([PERMISSIONS.VENDORS_CREATE])).toEqual(["vendor"]);
    expect(visibleKeys([PERMISSIONS.TEMPLATES_CREATE])).toEqual(["template"]);
  });

  it("links each action to its create route", () => {
    const hrefs = Object.fromEntries(
      CREATE_MENU_ACTIONS.map((action) => [action.key, action.href]),
    );
    expect(hrefs).toEqual({
      vendor: "/vendors/new",
      assessment: "/assessments/new",
      selfAssessment: "/self-assessment/new",
      template: "/templates/new",
    });
  });
});
