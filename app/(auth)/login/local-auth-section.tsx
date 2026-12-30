"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

import { Link } from "@/components/ui/link";
import { Separator } from "@/components/ui/separator";
import { readTokenFromFragment } from "@/lib/auth-token-fragment";

import { verifyBreakGlassTokenAction } from "./actions";
import { LoginForm } from "./login-form";

type LocalAuthSectionProps = {
  disableLocalAuth: boolean;
  hasSsoProviders: boolean;
};

export function LocalAuthSection({
  disableLocalAuth,
  hasSsoProviders,
}: LocalAuthSectionProps) {
  const translations = useTranslations("Auth.login");
  const [showLocalAuth, setShowLocalAuth] = useState(!disableLocalAuth);
  const [breakGlassToken, setBreakGlassToken] = useState("");
  const fragmentTokenRef = useRef<string | null>(null);
  const verificationStartedRef = useRef(false);

  useEffect(() => {
    if (!disableLocalAuth || verificationStartedRef.current) return;
    if (fragmentTokenRef.current === null) {
      fragmentTokenRef.current = readTokenFromFragment(
        window.location.hash,
        "breakGlass",
      );
      if (fragmentTokenRef.current) {
        window.history.replaceState(
          null,
          "",
          `${window.location.pathname}${window.location.search}`,
        );
      }
    }
    verificationStartedRef.current = true;
    const token = fragmentTokenRef.current;
    if (!token) {
      setShowLocalAuth(false);
      return;
    }
    void verifyBreakGlassTokenAction(token)
      .then((valid) => {
        if (valid) {
          setBreakGlassToken(token);
          setShowLocalAuth(true);
        } else {
          setShowLocalAuth(false);
        }
      })
      .catch(() => {
        setShowLocalAuth(false);
      });
  }, [disableLocalAuth]);

  if (!showLocalAuth) return null;

  return (
    <>
      <LoginForm breakGlassToken={breakGlassToken} />
      <Link
        href="/forgot-password"
        variant="muted"
        className="hover:text-primary-text text-center text-xs hover:underline"
      >
        {translations("forgot")}
      </Link>
      {hasSsoProviders ? (
        <div className="flex items-center gap-3">
          <Separator className="flex-1" />
          <span className="text-muted-foreground text-xs">
            {translations("or")}
          </span>
          <Separator className="flex-1" />
        </div>
      ) : null}
    </>
  );
}
