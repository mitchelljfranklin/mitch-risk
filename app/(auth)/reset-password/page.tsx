import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { SectionCard } from "@/components/section-card";
import { Link } from "@/components/ui/link";
import { getCurrentUser } from "@/lib/auth";
import { resolveLandingPath } from "@/lib/landing";
import { countUsers, findValidResetToken } from "@/lib/db/users";

import { ResetPasswordForm } from "./reset-password-form";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const translations = await getTranslations("Auth.reset");
  return { title: translations("title") };
}

type ResetPageProps = {
  searchParams: Promise<{ token?: string }>;
};

export default async function ResetPasswordPage({
  searchParams,
}: ResetPageProps) {
  if ((await countUsers()) === 0) {
    redirect("/setup");
  }
  const signedInUser = await getCurrentUser();
  if (signedInUser) {
    redirect(resolveLandingPath(signedInUser.permissions));
  }

  const translations = await getTranslations("Auth.reset");
  const { token } = await searchParams;

  if (!token) {
    return (
      <SectionCard
        title={translations("title")}
        description={translations("description")}
      >
        <p className="text-muted-foreground text-sm">
          {translations("missing")}{" "}
          <Link href="/forgot-password" className="hover:underline">
            {translations("forgotLink")}
          </Link>
          .
        </p>
      </SectionCard>
    );
  }

  const user = await findValidResetToken(token);

  if (!user) {
    return (
      <SectionCard
        title={translations("title")}
        description={translations("description")}
      >
        <p className="text-muted-foreground text-sm">
          {translations("expired")}{" "}
          <Link href="/forgot-password" className="hover:underline">
            {translations("forgotLink")}
          </Link>
          .
        </p>
      </SectionCard>
    );
  }

  return (
    <SectionCard
      title={translations("title")}
      description={translations("description")}
    >
      <p className="text-muted-foreground mb-4 text-sm">
        {translations("forUser", { email: user.email })}
      </p>
      <ResetPasswordForm token={token} />
    </SectionCard>
  );
}
