"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

import { Link } from "@/components/ui/link";
import { validateResetPasswordTokenAction } from "@/lib/actions/auth";
import { readTokenFromFragment } from "@/lib/auth-token-fragment";

import { ResetPasswordForm } from "./reset-password-form";

type ResetGateState =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "rateLimited" }
  | { status: "expired" }
  | { status: "valid"; email: string; token: string };

export function ResetPasswordGate() {
  const translations = useTranslations("Auth.reset");
  const forgotTranslations = useTranslations("Auth.forgot");
  const [state, setState] = useState<ResetGateState>({ status: "loading" });
  const fragmentTokenRef = useRef<string | null>(null);
  const validationStartedRef = useRef(false);

  useEffect(() => {
    if (validationStartedRef.current) return;
    if (fragmentTokenRef.current === null) {
      fragmentTokenRef.current = readTokenFromFragment(
        window.location.hash,
        "token",
      );
      if (fragmentTokenRef.current) {
        window.history.replaceState(
          null,
          "",
          `${window.location.pathname}${window.location.search}`,
        );
      }
    }
    validationStartedRef.current = true;
    const token = fragmentTokenRef.current;
    if (!token) {
      setState({ status: "missing" });
      return;
    }
    void validateResetPasswordTokenAction(token)
      .then((result) => {
        if (result.status === "valid") {
          setState({ status: "valid", email: result.email, token });
          return;
        }
        setState({ status: result.status });
      })
      .catch(() => {
        setState({ status: "expired" });
      });
  }, []);

  if (state.status === "loading") {
    return null;
  }

  if (state.status === "missing") {
    return (
      <p className="text-muted-foreground text-sm">
        {translations("missing")}{" "}
        <Link href="/forgot-password" className="hover:underline">
          {translations("forgotLink")}
        </Link>
        .
      </p>
    );
  }

  if (state.status === "rateLimited") {
    return (
      <p className="text-muted-foreground text-sm" role="alert">
        {forgotTranslations("rateLimited")}
      </p>
    );
  }

  if (state.status === "expired") {
    return (
      <p className="text-muted-foreground text-sm">
        {translations("expired")}{" "}
        <Link href="/forgot-password" className="hover:underline">
          {translations("forgotLink")}
        </Link>
        .
      </p>
    );
  }

  return (
    <>
      <p className="text-muted-foreground mb-4 text-sm">
        {translations("forUser", { email: state.email })}
      </p>
      <ResetPasswordForm token={state.token} />
    </>
  );
}
