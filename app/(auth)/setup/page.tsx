import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { SectionCard } from "@/components/section-card";
import { countUsers } from "@/lib/db/users";

import { SetupForm } from "./setup-form";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const translations = await getTranslations("Auth.setup");
  return { title: translations("title") };
}

export default async function SetupPage() {
  if ((await countUsers()) > 0) {
    redirect("/login");
  }

  const translations = await getTranslations("Auth.setup");

  return (
    <SectionCard
      title={translations("cardTitle")}
      description={translations("description")}
    >
      <SetupForm />
    </SectionCard>
  );
}
