import {
  type Control,
  type Framework,
  type Prisma,
} from "../../prisma/generated/prisma/client";

import { prisma } from "@/lib/prisma";

export type FrameworkWithCount = Framework & {
  _count: { controls: number };
};

export function listFrameworks(): Promise<FrameworkWithCount[]> {
  return prisma.framework.findMany({
    orderBy: [{ name: "asc" }, { id: "asc" }],
    include: { _count: { select: { controls: true } } },
  });
}

export function getFramework(frameworkId: string): Promise<Framework | null> {
  return prisma.framework.findUnique({ where: { id: frameworkId } });
}

export function countControlsForFramework(
  frameworkId: string,
): Promise<number> {
  return prisma.control.count({ where: { frameworkId } });
}

export function createFramework(
  input: Pick<Framework, "name" | "version" | "description">,
): Promise<Framework> {
  return prisma.framework.create({ data: input });
}

export function createControls(
  controls: Omit<Control, "id" | "createdAt" | "updatedAt">[],
): Promise<Prisma.BatchPayload> {
  return prisma.control.createMany({ data: controls });
}

export function listControls(
  frameworkId: string,
  search?: string,
): Promise<Control[]> {
  const trimmed = search?.trim();

  return prisma.control.findMany({
    where: {
      frameworkId,
      ...(trimmed
        ? {
            OR: [
              { code: { contains: trimmed, mode: "insensitive" } },
              { title: { contains: trimmed, mode: "insensitive" } },
              { domain: { contains: trimmed, mode: "insensitive" } },
              { guidance: { contains: trimmed, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: [{ order: "asc" }, { id: "asc" }],
  });
}

export function updateControlSharedResponsibility(
  controlId: string,
  isShared: boolean,
): Promise<Control> {
  return prisma.control.update({
    where: { id: controlId },
    data: { isSharedResponsibility: isShared },
  });
}

export async function listSharedResponsibilityControlIds(
  controlIds: string[],
): Promise<string[]> {
  if (controlIds.length === 0) return [];
  const controls = await prisma.control.findMany({
    where: { id: { in: controlIds }, isSharedResponsibility: true },
    select: { id: true },
  });
  return controls.map((control) => control.id);
}

export function getLatestFrameworkWithSharedControls(
  frameworkName: string,
  client: typeof prisma | Prisma.TransactionClient = prisma,
) {
  return client.framework.findFirst({
    where: { name: frameworkName },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true },
  });
}

export async function listFrameworksWithSharedControls(): Promise<
  { name: string }[]
> {
  const frameworks = await prisma.framework.findMany({
    where: { controls: { some: { isSharedResponsibility: true } } },
    select: { name: true },
    orderBy: [{ name: "asc" }, { createdAt: "desc" }, { id: "desc" }],
  });
  const seenNames = new Set<string>();
  const names: string[] = [];
  for (const framework of frameworks) {
    if (seenNames.has(framework.name)) continue;
    seenNames.add(framework.name);
    names.push(framework.name);
  }
  return names.map((name) => ({ name }));
}

export async function listControlOptions(): Promise<
  { id: string; code: string; title: string; frameworkName: string }[]
> {
  const controls = await prisma.control.findMany({
    include: { framework: { select: { name: true, version: true } } },
    orderBy: [{ framework: { name: "asc" } }, { order: "asc" }, { id: "asc" }],
  });

  return controls.map((control) => ({
    id: control.id,
    code: control.code,
    title: control.title,
    frameworkName: `${control.framework.name} ${control.framework.version}`,
  }));
}

export type ControlWithFramework = Control & { framework: Framework };

export function getControl(
  controlId: string,
): Promise<ControlWithFramework | null> {
  return prisma.control.findUnique({
    where: { id: controlId },
    include: { framework: true },
  });
}

export async function deleteFrameworkIfUnmapped(id: string): Promise<boolean> {
  const result = await prisma.framework.deleteMany({
    where: {
      id,
      controls: { none: { questionControls: { some: {} } } },
    },
  });
  return result.count > 0;
}

export function getMappedControlCountForFramework(
  frameworkId: string,
): Promise<number> {
  return prisma.control.count({
    where: { frameworkId, questionControls: { some: {} } },
  });
}

export function listAllFrameworks() {
  return prisma.framework.findMany({
    select: { id: true, name: true, version: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
}

export async function getAllMappedControlIds(): Promise<Set<string>> {
  const mappings = await prisma.questionControl.findMany({
    select: { controlId: true },
    distinct: ["controlId"],
  });
  return new Set(mappings.map((mapping) => mapping.controlId));
}

export function listControlsForGapAnalysis() {
  return prisma.control.findMany({
    select: {
      id: true,
      frameworkId: true,
      code: true,
      title: true,
      domain: true,
    },
    orderBy: [{ domain: "asc" }, { code: "asc" }, { id: "asc" }],
  });
}

export async function createFrameworkWithControls(input: {
  name: string;
  version: string;
  description: string;
  controls: Omit<Control, "id" | "createdAt" | "updatedAt" | "frameworkId">[];
}): Promise<Framework> {
  return prisma.$transaction(async (tx) => {
    const framework = await tx.framework.create({
      data: {
        name: input.name,
        version: input.version,
        description: input.description,
      },
    });

    await tx.control.createMany({
      data: input.controls.map((control) => ({
        ...control,
        frameworkId: framework.id,
      })),
    });

    return framework;
  });
}
