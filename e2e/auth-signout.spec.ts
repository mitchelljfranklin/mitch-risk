import { expect, test } from "@playwright/test";

import { signInAsViewer } from "./helpers";

test("signing out revokes a copied session cookie", async ({ browser }) => {
  const originalContext = await browser.newContext();
  const copiedContext = await browser.newContext();
  try {
    const originalPage = await originalContext.newPage();
    await signInAsViewer(originalPage);
    const sessionCookies = (await originalContext.cookies()).filter((cookie) =>
      cookie.name.includes("session-token"),
    );
    expect(sessionCookies.length).toBeGreaterThan(0);

    await originalPage.getByRole("button", { name: "E2E Viewer" }).click();
    await originalPage.getByRole("menuitem", { name: "Sign out" }).click();
    await originalPage.waitForURL("**/login");

    await copiedContext.addCookies(sessionCookies);
    const copiedPage = await copiedContext.newPage();
    await copiedPage.goto("/dashboard");
    await expect(copiedPage).toHaveURL(/\/login(?:\?|$)/);
  } finally {
    await originalContext.close();
    await copiedContext.close();
  }
});
