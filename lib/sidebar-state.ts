export const SIDEBAR_COOKIE_NAME = "sidebar_state";

export function parseSidebarOpenCookie(value: string | undefined): boolean {
  return value !== "false";
}
