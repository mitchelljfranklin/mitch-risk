"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { PERMISSION_GROUPS, permissionLabelKey } from "@/lib/permissions";

type PermissionSelectorProps = {
  allowedPermissions: readonly string[];
  defaultFullAccess?: boolean;
};

export function PermissionSelector({
  allowedPermissions,
  defaultFullAccess = true,
}: PermissionSelectorProps) {
  const translations = useTranslations("Admin.permissions");
  const [fullAccess, setFullAccess] = useState(defaultFullAccess);
  const groups = PERMISSION_GROUPS.map((group) => ({
    ...group,
    permissions: group.permissions.filter((permission) =>
      allowedPermissions.includes(permission.key),
    ),
  })).filter((group) => group.permissions.length > 0);

  return (
    <div className="flex flex-col gap-4 rounded-md border p-4">
      <div className="flex items-center gap-3">
        <Checkbox
          id="fullAccess"
          name="fullAccess"
          checked={fullAccess}
          onCheckedChange={(checked) => setFullAccess(!!checked)}
        />
        <Label htmlFor="fullAccess" className="text-sm font-medium">
          {translations("fullAccess")}
        </Label>
      </div>
      <p className="text-muted-foreground text-xs">
        {translations("fullAccessHint")}
      </p>

      {!fullAccess && (
        <div className="flex flex-col gap-4 border-t pt-4">
          {groups.map((group) => (
            <fieldset key={group.resource} className="flex flex-col gap-2">
              <legend className="text-xs font-semibold">
                {translations(`groups.${group.resource}`)}
              </legend>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {group.permissions.map((permission) => (
                  <div key={permission.key} className="flex items-center gap-2">
                    <Checkbox
                      id={`perm-${permission.key}`}
                      name="permissions"
                      value={permission.key}
                    />
                    <Label
                      htmlFor={`perm-${permission.key}`}
                      className="text-xs font-normal"
                    >
                      {translations(
                        `items.${permissionLabelKey(permission.key)}`,
                      )}
                    </Label>
                  </div>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      )}
    </div>
  );
}
