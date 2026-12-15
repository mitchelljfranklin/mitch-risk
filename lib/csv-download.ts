import { CSV_BOM } from "@/lib/utils";

export function downloadText(text: string, filename: string, mimeType: string) {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function downloadCsv(csv: string, filename: string) {
  // Excel on Windows decodes CSV as the ANSI codepage unless a BOM marks the
  // file as UTF-8, which turns characters like the em dash into mojibake.
  downloadText(`${CSV_BOM}${csv}`, filename, "text/csv;charset=utf-8");
}
