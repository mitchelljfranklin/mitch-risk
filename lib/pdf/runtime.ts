import { createTranslator } from "next-intl";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";

import { localeDirection, type Locale } from "@/lib/i18n/config";
import { loadMessages } from "@/lib/i18n/messages";
import {
  pdfFontFamily,
  registerPdfFonts,
  type PdfFontFamily,
} from "@/lib/pdf/fonts";
import {
  type PdfDateFormatOptions,
  type PdfFormatter,
  type PdfTranslate,
} from "@/lib/pdf-i18n";

export type PdfRuntime = {
  translations: PdfTranslate;
  dateFormatter: PdfFormatter;
  fontFamily: PdfFontFamily;
  direction: "ltr" | "rtl";
  formatDate: (value: Date | number, options?: PdfDateFormatOptions) => string;
};

const DEFAULT_DATE_OPTIONS: PdfDateFormatOptions = {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
};

export async function createPdfRuntime(): Promise<PdfRuntime> {
  const translations = await getTranslations("Pdf");
  const locale = await getLocale();
  const fontFamily = pdfFontFamily(locale);
  const direction = localeDirection(locale);
  registerPdfFonts();
  const formatter = await getFormatter();
  const translate: PdfTranslate = Object.assign(
    (key: string, values?: Record<string, string | number>) =>
      translations(key, values),
    { has: (key: string) => translations.has(key) },
  );
  const dateFormatter: PdfFormatter = {
    dateTime: (value, options) => formatter.dateTime(value, options),
  };

  return {
    translations: translate,
    dateFormatter,
    fontFamily,
    direction,
    formatDate: (value, options = DEFAULT_DATE_OPTIONS) =>
      dateFormatter.dateTime(value, options),
  };
}

function hasMessageKey(messages: unknown, key: string): boolean {
  let node: unknown = messages;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null || !(part in node)) {
      return false;
    }
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string";
}

export async function createPdfRuntimeForLocale(
  locale: Locale,
): Promise<PdfRuntime> {
  const messages = await loadMessages(locale);
  const translator = createTranslator({
    locale,
    messages,
    namespace: "Pdf",
  }) as unknown as {
    (key: string, values?: Record<string, string | number>): string;
  };
  const translate: PdfTranslate = Object.assign(
    (key: string, values?: Record<string, string | number>) =>
      translator(key, values),
    { has: (key: string) => hasMessageKey(messages.Pdf, key) },
  );
  const fontFamily = pdfFontFamily(locale);
  const direction = localeDirection(locale);
  registerPdfFonts();
  const dateFormatter: PdfFormatter = {
    dateTime: (value, options) =>
      new Intl.DateTimeFormat(
        locale,
        options as Intl.DateTimeFormatOptions,
      ).format(value),
  };
  return {
    translations: translate,
    dateFormatter,
    fontFamily,
    direction,
    formatDate: (value, options = DEFAULT_DATE_OPTIONS) =>
      dateFormatter.dateTime(value, options),
  };
}

export function summarizeGeneratedDate(
  runtime: Pick<PdfRuntime, "translations" | "formatDate">,
  date = new Date(),
): string {
  return runtime.translations("common.generated", {
    date: runtime.formatDate(date),
  });
}
