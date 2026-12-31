import { PERMISSIONS, type Permission, hasPermission } from "@/lib/permissions";

export type CreateMenuActionKey =
  "vendor" | "assessment" | "selfAssessment" | "template";

export type CreateMenuAction = {
  key: CreateMenuActionKey;
  href: string;
  permissions: readonly Permission[];
};

export const CREATE_MENU_ACTIONS: readonly CreateMenuAction[] = [
  {
    key: "vendor",
    href: "/vendors/new",
    permissions: [PERMISSIONS.VENDORS_CREATE],
  },
  {
    key: "assessment",
    href: "/assessments/new",
    permissions: [PERMISSIONS.ASSESSMENTS_CREATE, PERMISSIONS.VENDORS_VIEW],
  },
  {
    key: "selfAssessment",
    href: "/self-assessment/new",
    permissions: [PERMISSIONS.ASSESSMENTS_CREATE, PERMISSIONS.ASSESSMENTS_EDIT],
  },
  {
    key: "template",
    href: "/templates/new",
    permissions: [PERMISSIONS.TEMPLATES_CREATE],
  },
];

export function getVisibleCreateMenuActions(
  permissions: readonly string[],
): CreateMenuAction[] {
  return CREATE_MENU_ACTIONS.filter((action) =>
    action.permissions.every((permission) =>
      hasPermission(permissions, permission),
    ),
  );
}
