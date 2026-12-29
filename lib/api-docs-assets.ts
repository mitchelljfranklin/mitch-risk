const SWAGGER_UI_BASE = "https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.36.0";

export const SWAGGER_UI_ASSETS = {
  bundle: {
    src: `${SWAGGER_UI_BASE}/swagger-ui-bundle.js`,
    integrity:
      "sha384-fUpRgC19yPykTqzdrUbdAg8NTiu16NEKf9U12J+IJWCg8/1mEI8f2+PEIz60Wyd+",
  },
  standalonePreset: {
    src: `${SWAGGER_UI_BASE}/swagger-ui-standalone-preset.js`,
    integrity:
      "sha384-My2aDM4r2Mbm3ybHcubKm9O9U8FEjvF/O5nGvE9YK5dzqOTbWEKa79RPJ1krdMaF",
  },
  stylesheet: {
    href: `${SWAGGER_UI_BASE}/swagger-ui.css`,
    integrity:
      "sha384-z/AtSaOHGn5MJ5auAHXUypohywlIWLBZo1jeGmhdpVIbCnFhxAH92cwdV41oyINc",
  },
} as const;
