import type { Metadata } from "next";
import { Geist, Geist_Mono, Poppins } from "next/font/google";
import { headers } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { Direction } from "radix-ui";
import { localeDirection } from "@/lib/i18n/config";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { ThemeTokens } from "@/lib/theme-tokens";
import { getAppearanceSettings, getOrganizationSettings } from "@/lib/settings";

const poppins = Poppins({
  variable: "--font-sans",
  weight: ["400", "500", "600", "700"],
  subsets: ["latin", "devanagari"],
  display: "swap",
});

const geistSans = Geist({
  variable: "--font-geist",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  const [organization, appearance] = await Promise.all([
    getOrganizationSettings(),
    getAppearanceSettings(),
  ]).catch((error) => {
    console.error(
      "Failed to load settings for metadata:",
      error instanceof Error ? error.message : String(error),
    );
    return [{ name: "mitch-risk" }, { logoKey: "" }] as const;
  });

  const translations = await getTranslations("Metadata");
  const organizationName = organization.name || "mitch-risk";
  const icons = appearance.logoKey
    ? [{ url: `/api/brand/logo?v=${appearance.logoKey}` }]
    : [{ url: "/favicon.ico" }];

  return {
    title: { template: `%s — ${organizationName}`, default: organizationName },
    description: translations("description"),
    icons,
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const locale = await getLocale();
  const direction = localeDirection(locale);
  const messages = await getMessages();
  const translations = await getTranslations("Common");

  return (
    <html
      lang={locale}
      dir={direction}
      suppressHydrationWarning
      className={`${poppins.variable} ${geistSans.variable} ${geistMono.variable}`}
    >
      <body className="min-h-svh antialiased">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <Direction.DirectionProvider dir={direction}>
            <a
              href="#main-content"
              className="bg-primary text-primary-foreground sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded-md focus:px-4 focus:py-2"
            >
              {translations("skipToContent")}
            </a>
            <ThemeProvider
              attribute="class"
              defaultTheme="system"
              enableSystem
              disableTransitionOnChange
              nonce={nonce}
            >
              <ThemeTokens />
              {children}
            </ThemeProvider>
          </Direction.DirectionProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
