"use client";

import { useEffect, useMemo, useState } from "react";
import { useActionState } from "react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  ALL_PERMISSIONS,
  PERMISSION_GROUPS,
  SYSTEM_ROLE_NAMES,
  arePermissionsSubset,
  permissionLabelKey,
  summarizeRolePermissions,
} from "@/lib/permissions";
import {
  type RoleActionState,
  createRoleAction,
  deleteRoleAction,
  duplicateRoleAction,
  updateRoleAction,
} from "@/lib/actions/roles";
import { useActionFeedback } from "@/hooks/use-action-feedback";

export type RoleView = {
  id: string;
  name: string;
  description: string | null;
  permissions: string[];
  isSystem: boolean;
  userCount: number;
};

const initialState: RoleActionState = undefined;

const COVERAGE_VARIANT = {
  full: "default",
  partial: "secondary",
} as const;

function PermissionSummary({ permissions }: { permissions: string[] }) {
  const translations = useTranslations("Admin.permissions");
  const summary = summarizeRolePermissions(permissions);
  const active = summary.filter((group) => group.coverage !== "none");
  const granted = permissions.filter((permission) =>
    (ALL_PERMISSIONS as readonly string[]).includes(permission),
  ).length;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-muted-foreground text-xs">
        {translations("permissionCount", {
          granted,
          total: ALL_PERMISSIONS.length,
        })}
      </span>
      {active.map((group) => (
        <Badge
          key={group.resource}
          variant={COVERAGE_VARIANT[group.coverage as "full" | "partial"]}
          className="text-xs"
        >
          {translations(`groups.${group.resource}`)}
          {group.coverage === "partial"
            ? ` ${group.granted}/${group.total}`
            : ""}
        </Badge>
      ))}
    </div>
  );
}

function checkboxState(
  allChecked: boolean,
  someChecked: boolean,
): boolean | "indeterminate" {
  if (allChecked) return true;
  if (someChecked) return "indeterminate";
  return false;
}

function PermissionMatrix({
  selected,
  allowedPermissions,
  onToggle,
  onToggleGroup,
  onToggleAll,
}: {
  selected: Set<string>;
  allowedPermissions: readonly string[];
  onToggle: (key: string) => void;
  onToggleGroup: (keys: string[], next: boolean) => void;
  onToggleAll: (next: boolean) => void;
}) {
  const translations = useTranslations("Admin.permissions");
  const groups = PERMISSION_GROUPS.map((group) => ({
    ...group,
    permissions: group.permissions.filter((permission) =>
      allowedPermissions.includes(permission.key),
    ),
  })).filter((group) => group.permissions.length > 0);
  const allChecked = allowedPermissions.every((key) => selected.has(key));
  const someChecked = allowedPermissions.some((key) => selected.has(key));

  return (
    <div className="grid gap-4">
      {allowedPermissions.length > 0 ? (
        <label className="flex items-center gap-2 text-sm font-medium">
          <Checkbox
            checked={checkboxState(allChecked, someChecked)}
            onCheckedChange={(value) => onToggleAll(value === true)}
          />
          {translations("selectAll")}
        </label>
      ) : null}
      <div className="grid gap-3">
        {groups.map((group) => {
          const keys = group.permissions.map((permission) => permission.key);
          const groupChecked = keys.every((key) => selected.has(key));
          const groupSome = keys.some((key) => selected.has(key));
          return (
            <div
              key={group.resource}
              className="grid gap-2 rounded-md border p-3"
            >
              <label className="flex items-center gap-2 text-sm font-medium">
                <Checkbox
                  checked={checkboxState(groupChecked, groupSome)}
                  onCheckedChange={(value) =>
                    onToggleGroup(keys, value === true)
                  }
                />
                {translations(`groups.${group.resource}`)}
              </label>
              <div className="grid gap-2 pl-6 sm:grid-cols-2">
                {group.permissions.map((permission) => (
                  <label
                    key={permission.key}
                    className="flex items-center gap-2 text-sm"
                  >
                    <Checkbox
                      checked={selected.has(permission.key)}
                      onCheckedChange={() => onToggle(permission.key)}
                    />
                    {translations(
                      `items.${permissionLabelKey(permission.key)}`,
                    )}
                  </label>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

type EditorTarget = RoleView | "new";

function RoleEditorSheet({
  target,
  allowedPermissions,
  onClose,
}: {
  target: EditorTarget;
  allowedPermissions: readonly string[];
  onClose: () => void;
}) {
  const isNew = target === "new";
  const role = isNew ? null : target;
  const isAdmin = role?.name === SYSTEM_ROLE_NAMES.ADMIN;
  const nameLocked = role?.isSystem ?? false;
  const translations = useTranslations("Admin.roles");

  const action = isNew ? createRoleAction : updateRoleAction;
  const [state, formAction, isPending] = useActionState(action, initialState);

  let submitLabel: string;
  if (isPending) submitLabel = translations("saving");
  else if (isNew) submitLabel = translations("create");
  else submitLabel = translations("saveChanges");
  useActionFeedback(state);

  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(role?.permissions ?? []),
  );

  useEffect(() => {
    if (state?.ok) {
      onClose();
    }
  }, [state, onClose]);

  function toggle(key: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleGroup(keys: string[], on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const key of keys) {
        if (on) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  }

  function toggleAll(on: boolean) {
    setSelected(on ? new Set(allowedPermissions) : new Set());
  }

  return (
    <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
      <SheetHeader>
        <SheetTitle>
          {isNew ? translations("createTitle") : role?.name}
        </SheetTitle>
        <SheetDescription>
          {isAdmin
            ? translations("adminLocked")
            : translations("editorDescription")}
        </SheetDescription>
      </SheetHeader>

      {isAdmin ? (
        <div className="flex flex-col gap-4 px-4">
          <PermissionSummary permissions={role?.permissions ?? []} />
        </div>
      ) : (
        <form action={formAction} className="flex flex-1 flex-col gap-4 px-4">
          {!isNew ? (
            <input type="hidden" name="roleId" value={role?.id} />
          ) : null}
          {[...selected].map((key) => (
            <input key={key} type="hidden" name="permissions" value={key} />
          ))}

          <div className="grid gap-2">
            <Label htmlFor="role-name">{translations("name")}</Label>
            <Input
              id="role-name"
              name="name"
              defaultValue={role?.name ?? ""}
              disabled={nameLocked}
              maxLength={50}
              required
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="role-description">
              {translations("description")}
            </Label>
            <Input
              id="role-description"
              name="description"
              defaultValue={role?.description ?? ""}
              maxLength={200}
            />
          </div>

          <PermissionMatrix
            selected={selected}
            allowedPermissions={allowedPermissions}
            onToggle={toggle}
            onToggleGroup={toggleGroup}
            onToggleAll={toggleAll}
          />

          <SheetFooter className="px-0">
            <Button type="submit" disabled={isPending}>
              {submitLabel}
            </Button>
            <Button type="button" variant="outline" onClick={onClose}>
              {translations("cancel")}
            </Button>
          </SheetFooter>
        </form>
      )}
    </SheetContent>
  );
}

export function RolesManager({
  roles,
  actorPermissions,
  actorRoleId,
}: {
  roles: RoleView[];
  actorPermissions: string[];
  actorRoleId: string;
}) {
  const translations = useTranslations("Admin.roles");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<EditorTarget | null>(null);

  const canEditRole = (role: RoleView) =>
    role.name !== SYSTEM_ROLE_NAMES.ADMIN &&
    role.id !== actorRoleId &&
    arePermissionsSubset(role.permissions, actorPermissions);
  const canDuplicateRole = (role: RoleView) =>
    arePermissionsSubset(role.permissions, actorPermissions);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return roles;
    return roles.filter((role) => role.name.toLowerCase().includes(term));
  }, [roles, query]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Input
          placeholder={translations("searchPlaceholder")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="max-w-xs"
        />
        <Button size="sm" onClick={() => setEditing("new")}>
          {translations("newRole")}
        </Button>
      </div>

      {filtered.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {translations("noMatch")}
        </p>
      ) : (
        <div className="flex flex-col divide-y rounded-lg border">
          {filtered.map((role) => {
            const editable = canEditRole(role);
            const duplicable = canDuplicateRole(role);
            const summary = (
              <>
                <span className="flex items-center gap-2 text-sm font-medium">
                  {role.name}
                  {role.isSystem ? (
                    <Badge variant="outline" className="text-xs">
                      {translations("system")}
                    </Badge>
                  ) : null}
                  <span className="text-muted-foreground text-xs font-normal">
                    {translations("userCount", { count: role.userCount })}
                  </span>
                </span>
                <PermissionSummary permissions={role.permissions} />
              </>
            );

            return (
              <div
                key={role.id}
                className="flex items-center justify-between gap-3 p-3"
              >
                {editable ? (
                  <button
                    type="button"
                    onClick={() => setEditing(role)}
                    className="hover:text-primary flex flex-1 flex-col items-start gap-1 text-left"
                  >
                    {summary}
                  </button>
                ) : (
                  <div className="flex flex-1 flex-col items-start gap-1 text-left">
                    {summary}
                  </div>
                )}

                <div className="flex shrink-0 items-center gap-1">
                  {editable ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditing(role)}
                    >
                      {translations("edit")}
                    </Button>
                  ) : null}
                  {duplicable ? (
                    <form action={duplicateRoleAction}>
                      <input type="hidden" name="roleId" value={role.id} />
                      <Button type="submit" size="sm" variant="ghost">
                        {translations("duplicate")}
                      </Button>
                    </form>
                  ) : null}
                  {editable && !role.isSystem ? (
                    <form
                      id={`delete-role-${role.id}`}
                      action={deleteRoleAction}
                    >
                      <input type="hidden" name="roleId" value={role.id} />
                      <ConfirmDialog
                        title={translations("deleteTitle")}
                        description={translations("deleteDescription", {
                          name: role.name,
                        })}
                        confirmLabel={translations("delete")}
                        formId={`delete-role-${role.id}`}
                      >
                        <Button type="button" size="sm" variant="ghost">
                          {translations("delete")}
                        </Button>
                      </ConfirmDialog>
                    </form>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Sheet
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        {editing !== null ? (
          <RoleEditorSheet
            key={editing === "new" ? "new" : editing.id}
            target={editing}
            allowedPermissions={actorPermissions}
            onClose={() => setEditing(null)}
          />
        ) : null}
      </Sheet>
    </div>
  );
}
