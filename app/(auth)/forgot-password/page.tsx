import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { SectionCard } from "@/components/section-card";
import { getCurrentUser } from "@/lib/auth";
import { resolveLandingPath } from "@/lib/landing";
import { countUsers } from "@/lib/db/users";

import { ForgotPasswordForm } from "./forgot-password-form";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const translations = await getTranslations("Auth.forgot");
  return { title: translations("title") };
}

export default async function ForgotPasswordPage() {
  if ((await countUsers()) === 0) {
    redirect("/setup");
  }
  const signedInUser = await getCurrentUser();
  if (signedInUser) {
    redirect(resolveLandingPath(signedInUser.permissions));
  }

  const translations = await getTranslations("Auth.forgot");

  return (
    <SectionCard
      title={translations("title")}
      description={translations("description")}
    >
      <ForgotPasswordForm />
    </SectionCard>
  );
}
