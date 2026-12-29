"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

import { SWAGGER_UI_ASSETS } from "@/lib/api-docs-assets";

function loadScript(src: string, integrity: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.integrity = integrity;
    script.crossOrigin = "anonymous";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });
}

export default function DocsPage() {
  const translations = useTranslations("ApiDocs");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initialized = useRef(false);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    loadScript(
      SWAGGER_UI_ASSETS.bundle.src,
      SWAGGER_UI_ASSETS.bundle.integrity,
    )
      .then(() =>
        loadScript(
          SWAGGER_UI_ASSETS.standalonePreset.src,
          SWAGGER_UI_ASSETS.standalonePreset.integrity,
        ),
      )
      .then(() => {
        const SwaggerUIBundle = (window as unknown as Record<string, unknown>)
          .SwaggerUIBundle as Record<string, unknown> | undefined;
        const SwaggerUIStandalonePreset = (
          window as unknown as Record<string, unknown>
        ).SwaggerUIStandalonePreset as { default?: unknown } | undefined;

        if (!SwaggerUIBundle) {
          setError(translations("loadFailed"));
          return;
        }

        (
          SwaggerUIBundle as Record<string, unknown> & {
            (...args: unknown[]): void;
          }
        )({
          url: "/api/docs",
          dom_id: "#swagger-ui",
          deepLinking: true,
          presets: [
            (SwaggerUIBundle as { presets: { apis: unknown } }).presets.apis,
            SwaggerUIStandalonePreset,
          ],
          layout: "StandaloneLayout",
          defaultModelsExpandDepth: -1,
          docExpansion: "list",
          filter: true,
          tryItOutEnabled: true,
          persistAuthorization: true,
        });
        setReady(true);
      })
      .catch(() => {
        setError(translations("loadFailed"));
      });
  }, [translations]);

  return (
    <>
      <link
        rel="stylesheet"
        href={SWAGGER_UI_ASSETS.stylesheet.href}
        integrity={SWAGGER_UI_ASSETS.stylesheet.integrity}
        crossOrigin="anonymous"
      />
      <main id="main-content" style={{ height: "100vh" }}>
        <div id="swagger-ui" />
        {!ready && !error ? (
          <div className="text-muted-foreground p-10 text-center text-sm">
            {translations("loading")}
          </div>
        ) : null}
        {error ? (
          <div className="text-destructive p-10 text-center text-sm">
            {error}
          </div>
        ) : null}
      </main>
    </>
  );
}
