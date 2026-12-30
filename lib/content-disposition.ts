function encodeRfc5987(value: string): string {
  return encodeURIComponent(value).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export function buildContentDisposition(
  filename: string,
  options?: { inline?: boolean },
): string {
  const disposition = options?.inline ? "inline" : "attachment";
  const fallbackFilename =
    filename.replace(/[^A-Za-z0-9._-]/g, "_") || "download";
  return `${disposition}; filename="${fallbackFilename}"; filename*=UTF-8''${encodeRfc5987(filename)}`;
}
