const FIELD_LABELS: Record<string, string> = {
  assignedToId: "Assigned to",
  contractRenewalDate: "Contract renewal date",
  contractValue: "Contract value",
  dataSensitivity: "Data sensitivity",
  externalId: "External ID",
  frameworkName: "Framework",
  geographicRisk: "Geographic risk",
  issuedDate: "Issued date",
  expiresDate: "Expiry date",
  ownerId: "Owner",
  resolutionNote: "Resolution note",
  serviceDescription: "Service description",
};

function normalizeAuditValue(value: unknown): unknown {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  if (value === undefined || value === "") {
    return null;
  }
  if (Array.isArray(value)) {
    return value.length === 0 ? null : value.map(String).sort();
  }
  return value;
}

export function auditValuesEqual(left: unknown, right: unknown): boolean {
  return (
    JSON.stringify(normalizeAuditValue(left)) ===
    JSON.stringify(normalizeAuditValue(right))
  );
}

export function changedAuditFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  fields: readonly string[],
): string[] {
  return fields.filter(
    (field) => !auditValuesEqual(before[field], after[field]),
  );
}

export function auditChangesMeta(
  fields: readonly string[],
): { changes: string[] } | undefined {
  return fields.length > 0 ? { changes: [...fields] } : undefined;
}

export function auditFieldLabel(field: string): string {
  const override = FIELD_LABELS[field];
  if (override) {
    return override;
  }
  return field
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .toLowerCase()
    .replace(/^./, (character) => character.toUpperCase());
}
