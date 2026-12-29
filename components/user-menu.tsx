"use client";

import { Check, ChevronsUpDown, Languages, LogOut, User } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLocaleSwitch } from "@/hooks/use-locale-switch";
import { signOutAction } from "@/lib/actions/auth";
import { LOCALE_LABELS, LOCALES } from "@/lib/i18n/config";

type UserMenuProps = {
  name: string;
  email: string;
  role: string;
  canViewProfile: boolean;
};

export function UserMenu({ name, email, role, canViewProfile }: UserMenuProps) {
  const translations = useTranslations("Shell.header");
  const { locale, switchLocale } = useLocaleSwitch();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="gap-2">
          <span dir="auto" className="max-w-40 truncate text-sm font-medium">
            {name}
          </span>
          <ChevronsUpDown aria-hidden="true" className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>
          <div className="flex flex-col">
            <span dir="auto" className="text-sm font-medium">
              {name}
            </span>
            <span dir="auto" className="text-muted-foreground text-xs">
              {email}
            </span>
            <span className="text-muted-foreground text-xs capitalize">
              {role.toLowerCase()}
            </span>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {canViewProfile ? (
          <DropdownMenuItem asChild>
            <Link
              href="/profile"
              className="flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none"
            >
              <User aria-hidden="true" className="size-4" />
              {translations("profile")}
            </Link>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Languages aria-hidden="true" className="size-4" />
            {translations("language")}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            {LOCALES.map((availableLocale) => (
              <DropdownMenuItem
                key={availableLocale}
                onSelect={() => switchLocale(availableLocale)}
              >
                {LOCALE_LABELS[availableLocale]}
                {availableLocale === locale ? (
                  <Check aria-hidden="true" className="ms-auto size-4" />
                ) : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <form action={signOutAction}>
          <DropdownMenuItem
            asChild
            onSelect={(event) => event.preventDefault()}
          >
            <button
              type="submit"
              className="hover:bg-accent hover:text-accent-foreground flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none"
            >
              <LogOut aria-hidden="true" className="size-4" />
              {translations("signOut")}
            </button>
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
