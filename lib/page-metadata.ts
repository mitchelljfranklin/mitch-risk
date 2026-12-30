import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { getCurrentUser } from "@/lib/auth";
import { hasPermission, type Permission } from "@/lib/permissions";

type MetadataTranslate = (
  key: string,
  values?: Record<string, string | number>,
) => string;

type GatedMetadataTitleOptions<T> = {
  permissions: readonly Permission[];
  namespace: string;
  notFoundKey?: string;
  load: () => Promise<T | null>;
  formatTitle: (value: T, translations: MetadataTranslate) => string;
};

export async function generateGatedMetadataTitle<T>({
  permissions,
  namespace,
  notFoundKey = "notFound",
  load,
  formatTitle,
}: GatedMetadataTitleOptions<T>): Promise<Metadata> {
  const translations = (await getTranslations(
    namespace,
  )) as unknown as MetadataTranslate;
  const user = await getCurrentUser();
  const allowed =
    user !== null &&
    permissions.every((permission) =>
      hasPermission(user.permissions, permission),
    );
  if (!allowed) {
    return { title: translations(notFoundKey) };
  }
  const record = await load();
  if (record === null) {
    return { title: translations(notFoundKey) };
  }
  return { title: formatTitle(record, translations) };
}
