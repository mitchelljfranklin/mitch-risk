import { csvEscape } from "@/lib/utils";

export type VendorCsvRow = {
  id: string;
  name: string;
  externalId: string | null;
  contactName: string | null;
  contactEmail: string;
  ownerEmail?: string | null;
  tier: string | null;
  website: string | null;
  notes: string | null;
  serviceDescription: string | null;
  dataSensitivity: string | null;
  contractRenewalDate: string | Date | null;
  contractValue: string | null;
  geographicRisk: string | null;
  tags: string[];
};

const CSV_HEADER = [
  "id",
  "name",
  "externalid",
  "contactname",
  "contactemail",
  "owneremail",
  "tier",
  "website",
  "notes",
  "servicedescription",
  "datasensitivity",
  "contractrenewaldate",
  "contractvalue",
  "geographicrisk",
  "tags",
].join(",");

function formatContractRenewalDate(value: string | Date | null): string {
  if (!value) {
    return "";
  }
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  return value;
}

export function buildVendorCsv(vendors: readonly VendorCsvRow[]): string {
  const rows = vendors.map((vendor) =>
    [
      csvEscape(vendor.id),
      csvEscape(vendor.name),
      csvEscape(vendor.externalId ?? ""),
      csvEscape(vendor.contactName ?? ""),
      csvEscape(vendor.contactEmail),
      csvEscape(vendor.ownerEmail ?? ""),
      csvEscape(vendor.tier ?? ""),
      csvEscape(vendor.website ?? ""),
      csvEscape(vendor.notes ?? ""),
      csvEscape(vendor.serviceDescription ?? ""),
      csvEscape(vendor.dataSensitivity ?? ""),
      csvEscape(formatContractRenewalDate(vendor.contractRenewalDate)),
      csvEscape(vendor.contractValue ?? ""),
      csvEscape(vendor.geographicRisk ?? ""),
      csvEscape(vendor.tags?.length ? vendor.tags.join(", ") : ""),
    ].join(","),
  );
  return [CSV_HEADER, ...rows].join("\n");
}
