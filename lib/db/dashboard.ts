import { resolveDaysUntil } from "@/lib/dashboard-overview";
import { prisma } from "@/lib/prisma";

export type UpcomingKeyDateType = "Certification" | "Contract" | "Reassessment";

export type UpcomingKeyDate = {
  id: string;
  type: UpcomingKeyDateType;
  label: string;
  vendorId: string;
  vendorName: string;
  date: Date;
  daysUntil: number;
};

export async function listUpcomingKeyDates(
  withinDays = 60,
  limit: number | null = 10,
  types?: readonly UpcomingKeyDateType[],
): Promise<UpcomingKeyDate[]> {
  const now = new Date();
  const horizon = new Date(now);
  horizon.setDate(horizon.getDate() + withinDays);
  const wantsCertifications = !types || types.includes("Certification");
  const wantsContracts = !types || types.includes("Contract");
  const wantsReassessments = !types || types.includes("Reassessment");

  const [certifications, contracts, reassessments] = await Promise.all([
    wantsCertifications
      ? prisma.vendorCertification.findMany({
          where: { expiresDate: { lte: horizon } },
          select: {
            id: true,
            name: true,
            expiresDate: true,
            vendorId: true,
            vendor: { select: { name: true } },
          },
        })
      : Promise.resolve([]),
    wantsContracts
      ? prisma.vendor.findMany({
          where: { contractRenewalDate: { lte: horizon } },
          select: { id: true, name: true, contractRenewalDate: true },
        })
      : Promise.resolve([]),
    wantsReassessments
      ? prisma.assessment.findMany({
          where: {
            status: { not: "DRAFT" },
            recurrence: { not: "NONE" },
            nextRunAt: { not: null, lte: horizon },
          },
          select: {
            id: true,
            title: true,
            nextRunAt: true,
            vendorId: true,
            vendor: { select: { name: true } },
          },
        })
      : Promise.resolve([]),
  ]);

  const daysUntil = (date: Date) => resolveDaysUntil(date, now);

  const items: UpcomingKeyDate[] = [
    ...certifications.map((certification) => ({
      id: certification.id,
      type: "Certification" as const,
      label: certification.name,
      vendorId: certification.vendorId,
      vendorName: certification.vendor.name,
      date: certification.expiresDate,
      daysUntil: daysUntil(certification.expiresDate),
    })),
    ...contracts.map((vendor) => ({
      id: vendor.id,
      type: "Contract" as const,
      label: "Contract renewal",
      vendorId: vendor.id,
      vendorName: vendor.name,
      date: vendor.contractRenewalDate as Date,
      daysUntil: daysUntil(vendor.contractRenewalDate as Date),
    })),
    ...reassessments.map((assessment) => ({
      id: assessment.id,
      type: "Reassessment" as const,
      label: assessment.title,
      vendorId: assessment.vendorId,
      vendorName: assessment.vendor.name,
      date: assessment.nextRunAt as Date,
      daysUntil: daysUntil(assessment.nextRunAt as Date),
    })),
  ];

  const filteredItems = types
    ? items.filter((item) => types.includes(item.type))
    : items;
  filteredItems.sort(
    (firstItem, secondItem) =>
      firstItem.date.getTime() - secondItem.date.getTime(),
  );
  return limit === null ? filteredItems : filteredItems.slice(0, limit);
}
