"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useActionState } from "react";
import { Lock, MoreHorizontal, Pencil, Plus, Save } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ALL_PERMISSIONS,
  PERMISSION_GROUPS,
  SYSTEM_ROLE_NAMES,
  arePermissionsSubset,
  countValidPermissions,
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
import { cn } from "@/lib/utils";

export type RoleView = {
  id: string;
  name: string;
  description: string | null;
  permissions: string[];
  isSystem: boolean;
  userCount: number;
};

const initialState: RoleActionState = undefined;

const MAX_VISIBLE_PERMISSION_GROUPS = 3;

const AVATAR_TONES = [
  "bg-primary/10 text-primary-text",
  "bg-success/10 text-success-text",
  "bg-warning/10 text-warning-text",
  "bg-muted text-muted-foreground",
];

function roleInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }
  return (parts[0]?.slice(0, 2) ?? "?").toUpperCase();
}

function roleAvatarTone(name: string): string {
  if (name === SYSTEM_ROLE_NAMES.ADMIN) return "bg-primary/10 text-primary-text";
  if (name === SYSTEM_ROLE_NAMES.REVIEWER)
    return "bg-success/10 text-success-text";
  if (name === SYSTEM_ROLE_NAMES.VIEWER)
    return "bg-warning/10 text-warning-text";

  let hash = 0;
  for (const character of name) {
    hash += character.codePointAt(0) ?? 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

function PermissionSummary({ permissions }: { permissions: string[] }) {
  const translations = useTranslations("Admin.permissions");
  const summary = summarizeRolePermissions(permissions);
  const active = summary.filter((group) => group.coverage !== "none");
  const visible = active.slice(0, MAX_VISIBLE_PERMISSION_GROUPS);
  const hiddenCount = active.length - visible.length;
  const granted = permissions.filter((permission) =>
    (ALL_PERMISSIONS as readonly string[]).includes(permission),
  ).length;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-muted-foreground text-xs whitespace-nowrap">
        {translations("permissionCount", {
          granted,
          total: ALL_PERMISSIONS.length,
        })}
      </span>
      {visible.map((group) => (
        <Badge
          key={group.resource}
          variant="secondary"
          className={cn(
            "text-xs",
            group.coverage === "full" && "bg-primary/10 text-foreground",
          )}
        >
          {translations(`groups.${group.resource}`)}
          {group.coverage === "partial"
            ? ` ${group.granted}/${group.total}`
            : ""}
        </Badge>
      ))}
      {hiddenCount > 0 ? (
        <Badge variant="outline" className="text-xs">
          +{hiddenCount}
        </Badge>
      ) : null}
    </div>
  );
}

function RoleTypeBadge({ isSystem }: { isSystem: boolean }) {
  const translations = useTranslations("Admin.roles");

  return (
    <Badge
      variant="secondary"
      className={cn("text-xs", !isSystem && "bg-primary/10 text-foreground")}
    >
      {isSystem ? translations("system") : translations("custom")}
    </Badge>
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
              <div className="grid gap-2 ps-6 sm:grid-cols-2">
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
              <Save aria-hidden="true" className="size-4" />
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

function RoleActionsMenu({
  role,
  editable,
  duplicable,
  onEdit,
}: {
  role: RoleView;
  editable: boolean;
  duplicable: boolean;
  onEdit: () => void;
}) {
  const translations = useTranslations("Admin.roles");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const duplicateFormRef = useRef<HTMLFormElement>(null);
  const deleteFormRef = useRef<HTMLFormElement>(null);
  const canDelete = editable && !role.isSystem;

  if (!editable && !duplicable) {
    return null;
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={translations("moreActions")}
            onClick={(event) => event.stopPropagation()}
          >
            <MoreHorizontal aria-hidden="true" className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          onClick={(event) => event.stopPropagation()}
        >
          {editable ? (
            <DropdownMenuItem onSelect={onEdit}>
              {translations("edit")}
            </DropdownMenuItem>
          ) : null}
          {duplicable ? (
            <DropdownMenuItem
              onSelect={() => duplicateFormRef.current?.requestSubmit()}
            >
              {translations("duplicate")}
            </DropdownMenuItem>
          ) : null}
          {canDelete ? (
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => setDeleteOpen(true)}
            >
              {translations("delete")}
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <form
        ref={duplicateFormRef}
        action={duplicateRoleAction}
        className="hidden"
      >
        <input type="hidden" name="roleId" value={role.id} />
      </form>

      {canDelete ? (
        <>
          <form
            ref={deleteFormRef}
            id={`delete-role-${role.id}`}
            action={deleteRoleAction}
            className="hidden"
          >
            <input type="hidden" name="roleId" value={role.id} />
          </form>
          <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
            <AlertDialogContent onClick={(event) => event.stopPropagation()}>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {translations("deleteTitle")}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {translations("deleteDescription", { name: role.name })}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{translations("cancel")}</AlertDialogCancel>
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => {
                    deleteFormRef.current?.requestSubmit();
                    setDeleteOpen(false);
                  }}
                >
                  {translations("delete")}
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      ) : null}
    </>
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
  const permissionTranslations = useTranslations("Admin.permissions");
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
          aria-label={translations("searchPlaceholder")}
          placeholder={translations("searchPlaceholder")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="max-w-xs"
        />
        <Button size="sm" onClick={() => setEditing("new")}>
          <Plus aria-hidden="true" className="size-4" />
          {translations("newRole")}
        </Button>
      </div>

      {filtered.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {translations("noMatch")}
        </p>
      ) : (
        <div className="border-border/60 overflow-x-auto rounded-lg border">
          <Table className="xl:table-fixed">
            <TableHeader>
              <TableRow>
                <TableHead className="xl:w-[30%]">
                  {translations("columnRole")}
                </TableHead>
                <TableHead className="hidden xl:table-cell xl:w-[10%]">
                  {translations("columnUsers")}
                </TableHead>
                <TableHead className="hidden xl:table-cell xl:w-[37%]">
                  {translations("columnPermissions")}
                </TableHead>
                <TableHead className="hidden xl:table-cell xl:w-[11%]">
                  {translations("columnType")}
                </TableHead>
                <TableHead className="text-end xl:w-[12%]">
                  <span className="sr-only">{translations("moreActions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((role) => {
                const editable = canEditRole(role);
                const duplicable = canDuplicateRole(role);
                const isAdmin = role.name === SYSTEM_ROLE_NAMES.ADMIN;

                return (
                  <TableRow
                    key={role.id}
                    className={editable ? "cursor-pointer" : undefined}
                    onClick={
                      editable
                        ? (event) => {
                            if (!(event.target instanceof Node)) return;
                            if (!event.currentTarget.contains(event.target)) {
                              return;
                            }
                            setEditing(role);
                          }
                        : undefined
                    }
                  >
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold",
                            roleAvatarTone(role.name),
                          )}
                        >
                          {roleInitials(role.name)}
                        </span>
                        <div className="flex min-w-0 flex-col">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <span
                              dir="auto"
                              className="truncate text-sm font-medium"
                            >
                              {role.name}
                            </span>
                            <span className="shrink-0 xl:hidden">
                              <RoleTypeBadge isSystem={role.isSystem} />
                            </span>
                          </div>
                          {role.description ? (
                            <span
                              dir="auto"
                              className="text-muted-foreground hidden truncate text-xs xl:block"
                            >
                              {role.description}
                            </span>
                          ) : null}
                          <span className="text-muted-foreground text-xs whitespace-normal xl:hidden">
                            {translations("userCount", {
                              count: role.userCount,
                            })}
                            {" · "}
                            {permissionTranslations("permissionCount", {
                              granted: countValidPermissions(role.permissions),
                              total: ALL_PERMISSIONS.length,
                            })}
                          </span>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden text-sm xl:table-cell">
                      {translations("userCount", { count: role.userCount })}
                    </TableCell>
                    <TableCell className="hidden xl:table-cell">
                      <PermissionSummary permissions={role.permissions} />
                    </TableCell>
                    <TableCell className="hidden xl:table-cell">
                      <RoleTypeBadge isSystem={role.isSystem} />
                    </TableCell>
                    <TableCell className="text-end">
                      {isAdmin ? (
                        <div className="flex items-center justify-end gap-1">
                          <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs font-medium">
                            <Lock aria-hidden="true" className="size-3.5" />
                            {translations("locked")}
                          </span>
                          <RoleActionsMenu
                            role={role}
                            editable={false}
                            duplicable={duplicable}
                            onEdit={() => setEditing(role)}
                          />
                        </div>
                      ) : (
                        <div className="flex items-center justify-end gap-1">
                          {editable ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={translations("edit")}
                              onClick={(event) => {
                                event.stopPropagation();
                                setEditing(role);
                              }}
                            >
                              <Pencil aria-hidden="true" className="size-4" />
                            </Button>
                          ) : null}
                          <RoleActionsMenu
                            role={role}
                            editable={editable}
                            duplicable={duplicable}
                            onEdit={() => setEditing(role)}
                          />
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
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
