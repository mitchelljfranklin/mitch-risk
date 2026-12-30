import { describe, expect, it } from "vitest";

import { SWAGGER_UI_ASSETS } from "@/lib/api-docs-assets";

describe("Swagger UI assets", () => {
  it("pins an exact version and provides SRI hashes for scripts and styles", () => {
    const urls = [
      SWAGGER_UI_ASSETS.bundle.src,
      SWAGGER_UI_ASSETS.standalonePreset.src,
      SWAGGER_UI_ASSETS.stylesheet.href,
    ];
    for (const url of urls) {
      expect(url).toMatch(
        /^https:\/\/cdn\.jsdelivr\.net\/npm\/swagger-ui-dist@5\.36\.0\//,
      );
    }
    for (const integrity of [
      SWAGGER_UI_ASSETS.bundle.integrity,
      SWAGGER_UI_ASSETS.standalonePreset.integrity,
      SWAGGER_UI_ASSETS.stylesheet.integrity,
    ]) {
      expect(integrity).toMatch(/^sha384-[A-Za-z0-9+/]+=*$/);
    }
  });
});
