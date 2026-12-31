import { expect, test } from "@playwright/test";

import {
  getOrganizationSettings,
  updateOrganizationSettings,
} from "@/lib/settings";
import { prisma } from "@/lib/prisma";

import { signInAsAdmin, waitForAppHydrated } from "./helpers";

test.describe("locale selection", () => {
  test("switches the auth screens and persists the choice", async ({
    page,
  }) => {
    await page.goto("/login");

    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();

    await page.getByRole("combobox", { name: "Change language" }).click();
    await page.getByRole("option", { name: "Español" }).click();

    await expect(
      page.getByRole("button", { name: "Iniciar sesión" }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "es");

    await page.reload();
    await expect(
      page.getByRole("button", { name: "Iniciar sesión" }),
    ).toBeVisible();

    await page.getByRole("combobox", { name: "Cambiar idioma" }).click();
    await page.getByRole("option", { name: "English" }).click();

    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  });
});

test.describe("organization default language", () => {
  test.beforeEach(async () => {
    const organization = await getOrganizationSettings();
    if (organization.defaultLocale !== "en") {
      await updateOrganizationSettings({
        ...organization,
        defaultLocale: "en",
      });
    }
  });

  test.afterEach(async () => {
    const organization = await getOrganizationSettings();
    if (organization.defaultLocale !== "en") {
      await updateOrganizationSettings({
        ...organization,
        defaultLocale: "en",
      });
    }
  });

  test("applies to visitors without a language cookie", async ({
    page,
    browser,
  }) => {
    await signInAsAdmin(page);
    await page.goto("/admin/general");

    await page.getByRole("combobox", { name: "Default language" }).click();
    await page.getByRole("option", { name: "Español" }).click();
    await page.getByRole("button", { name: "Save" }).first().click();
    await expect(page.getByText("Organization settings saved.")).toBeVisible({
      timeout: 15000,
    });

    const visitor = await browser.newContext({ locale: "en-US" });
    const visitorPage = await visitor.newPage();
    await visitorPage.goto("/login");
    await expect(
      visitorPage.getByRole("button", { name: "Iniciar sesión" }),
    ).toBeVisible();
    await visitor.close();
  });
});

test.describe("internal shell", () => {
  test.beforeEach(async () => {
    const organization = await getOrganizationSettings();
    if (organization.defaultLocale !== "en") {
      await updateOrganizationSettings({
        ...organization,
        defaultLocale: "en",
      });
    }
  });

  test("switches the shell language from the user menu", async ({ page }) => {
    await signInAsAdmin(page);

    const sidebar = page.locator("[data-slot='sidebar-inner']");
    await expect(
      sidebar.getByRole("link", { name: "Vendors" }).first(),
    ).toBeVisible();

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Language" }).hover();
    await page.getByRole("menuitem", { name: "Español" }).click();

    await expect(
      sidebar.getByRole("link", { name: "Proveedores" }).first(),
    ).toBeVisible();

    await page.reload();
    await expect(
      sidebar.getByRole("link", { name: "Proveedores" }).first(),
    ).toBeVisible();
    await waitForAppHydrated(page);

    await page.keyboard.press("Control+k");
    const commandPalette = page.getByRole("dialog", {
      name: "Paleta de comandos",
    });
    await expect(commandPalette).toBeVisible();
    await expect(
      commandPalette.getByPlaceholder("Buscar páginas..."),
    ).toBeVisible();
    await expect(
      commandPalette.getByText("Panel", { exact: true }),
    ).toBeVisible();
    await commandPalette.getByPlaceholder("Buscar páginas...").fill("zzzz");
    await expect(commandPalette.getByText("Sin resultados.")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(commandPalette).toBeHidden();

    await page.goto("/vendors/new");
    const breadcrumbs = page.getByRole("navigation", {
      name: "Ruta de navegación",
    });
    await expect(breadcrumbs).toBeVisible();
    await expect(
      breadcrumbs.getByRole("link", { name: "Inicio" }),
    ).toBeVisible();

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Idioma" }).hover();
    await page.getByRole("menuitem", { name: "English" }).click();

    await expect(
      sidebar.getByRole("link", { name: "Vendors" }).first(),
    ).toBeVisible();
  });

  test("generates the portfolio PDF in the selected language", async ({
    page,
  }) => {
    await signInAsAdmin(page);

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Language" }).hover();
    await page.getByRole("menuitem", { name: "Español" }).click();
    await expect(
      page.getByRole("link", { name: "Proveedores" }).first(),
    ).toBeVisible();

    const response = await page.request.get("/api/dashboard/report");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("application/pdf");
  });

  test("supports Japanese and bundled CJK PDF fonts", async ({ page }) => {
    await signInAsAdmin(page);

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Language" }).hover();
    await page.getByRole("menuitem", { name: "日本語" }).click();

    await expect(page.locator("html")).toHaveAttribute("lang", "ja");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await expect(
      page.getByRole("heading", { level: 1, name: "ベンダーリスクの概要" }),
    ).toBeVisible();

    const response = await page.request.get("/api/dashboard/report");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("application/pdf");
  });

  test("sets right-to-left direction for Arabic", async ({ page }) => {
    await signInAsAdmin(page);

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Language" }).hover();
    await page.getByRole("menuitem", { name: "العربية" }).click();

    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

    const activeSidebarLink = page.locator(
      '[data-slot="sidebar-menu-button"][data-active="true"]',
    );
    await expect(activeSidebarLink).toHaveAttribute("aria-current", "page");

    const viewport = page.viewportSize();
    const sidebarContainer = await page
      .locator('[data-slot="sidebar-container"]')
      .boundingBox();
    if (!viewport || !sidebarContainer) {
      throw new Error("Sidebar metrics unavailable in RTL layout.");
    }
    expect(sidebarContainer.x).toBeGreaterThan(viewport.width / 2);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "نظرة عامة على مخاطر المورد",
      }),
    ).toBeVisible();

    await page.goto("/assessments");
    const tableHead = page.locator('[data-slot="table-head"]').first();
    await expect(tableHead).toHaveClass(/tracking-label/);
    await expect(tableHead).toHaveClass(/font-subtext/);
    const labelTracking = await tableHead.evaluate(
      (element) => getComputedStyle(element).letterSpacing,
    );
    expect(labelTracking).toMatch(/^(normal|0px)$/);

    const response = await page.request.get("/api/dashboard/report");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("application/pdf");
  });

  test("translates the dashboard", async ({ page }) => {
    await signInAsAdmin(page);

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Language" }).hover();
    await page.getByRole("menuitem", { name: "Español" }).click();

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Resumen de riesgo de proveedores",
      }),
    ).toBeVisible();
    await expect(page.getByText("Evaluaciones creadas")).toBeVisible();
  });

  test("translates the vendors list", async ({ page }) => {
    await signInAsAdmin(page);

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Language" }).hover();
    await page.getByRole("menuitem", { name: "Español" }).click();
    await expect(
      page.getByRole("link", { name: "Proveedores" }).first(),
    ).toBeVisible();
    await page.goto("/vendors");

    await expect(
      page.getByRole("heading", { level: 1, name: "Proveedores" }),
    ).toBeVisible();
    await expect(
      page.getByText("Proveedores que evalúas para el riesgo de seguridad."),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Nuevo proveedor" }),
    ).toBeVisible();
  });

  test("translates the vendor detail page", async ({ page }) => {
    const vendor = await prisma.vendor.findFirst({ orderBy: { name: "asc" } });
    if (!vendor) {
      throw new Error("The seeded test database has no vendors.");
    }

    await signInAsAdmin(page);

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Language" }).hover();
    await page.getByRole("menuitem", { name: "Español" }).click();
    await expect(
      page.getByRole("link", { name: "Proveedores" }).first(),
    ).toBeVisible();

    await page.goto(`/vendors/${vendor.id}`);

    await expect(page.getByRole("tab", { name: "Resumen" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Cumplimiento" })).toBeVisible();
    await expect(
      page.getByRole("tab", { name: "Responsabilidades" }),
    ).toBeVisible();
    await expect(page.getByText("Perfil de riesgo")).toBeVisible();
    await expect(
      page.getByText("Certificaciones y acreditaciones"),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Editar" })).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Exportar CSV" }),
    ).toBeVisible();
  });

  test("translates the assessments list", async ({ page }) => {
    await signInAsAdmin(page);

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Language" }).hover();
    await page.getByRole("menuitem", { name: "Español" }).click();
    await expect(
      page.getByRole("link", { name: "Proveedores" }).first(),
    ).toBeVisible();

    await page.goto("/assessments");

    await expect(
      page.getByRole("heading", { level: 1, name: "Evaluaciones" }),
    ).toBeVisible();
    await expect(
      page.getByText("Evaluaciones enviadas a proveedores."),
    ).toBeVisible();
    await expect(page.getByLabel("Buscar")).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: "Filtrar evaluaciones por estado" }),
    ).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: "Ordenar evaluaciones" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Filtrar", exact: true }),
    ).toBeVisible();
    const scopeGroup = page.getByRole("group", {
      name: "Filtrar evaluaciones por ámbito",
    });
    await expect(
      scopeGroup.getByRole("button", { name: "Todas" }),
    ).toBeVisible();
    await expect(
      scopeGroup.getByRole("button", { name: "Mías" }),
    ).toBeVisible();
    await expect(
      scopeGroup.getByRole("button", { name: "Vencidas" }),
    ).toBeVisible();
    await expect(
      page.getByText("Esperando al proveedor", { exact: true }).first(),
    ).toBeVisible();
  });

  test("translates the new assessment page", async ({ page }) => {
    const vendor = await prisma.vendor.findFirst({ orderBy: { name: "asc" } });
    if (!vendor) {
      throw new Error("The seeded test database has no vendors.");
    }

    await signInAsAdmin(page);

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Language" }).hover();
    await page.getByRole("menuitem", { name: "Español" }).click();
    await expect(
      page.getByRole("link", { name: "Proveedores" }).first(),
    ).toBeVisible();

    await page.goto(`/vendors/${vendor.id}/assessments/new`);

    await expect(
      page.getByRole("heading", {
        name: `Nueva evaluación para ${vendor.name}`,
      }),
    ).toBeVisible();
    await expect(page.getByText("Detalles de la evaluación")).toBeVisible();
    await expect(page.getByText("Plantilla del cuestionario")).toBeVisible();
    await expect(page.getByText("Fecha de vencimiento")).toBeVisible();
    await expect(page.getByText("Revisor")).toBeVisible();
    await expect(page.getByRole("link", { name: "Cancelar" })).toBeVisible();
  });

  test("translates the assessment detail page", async ({ page }) => {
    const assessment = await prisma.assessment.findFirst({
      where: { title: "E2E Assessment" },
    });
    if (!assessment) {
      throw new Error("The e2e assessment fixture was not created.");
    }
    const statusLabels: Record<string, string> = {
      DRAFT: "Borrador",
      SENT: "Esperando al proveedor",
      IN_PROGRESS: "En curso",
      SUBMITTED: "Enviado a revisión",
      UNDER_REVIEW: "En revisión",
      COMPLETED: "Completado",
    };

    await signInAsAdmin(page);

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Language" }).hover();
    await page.getByRole("menuitem", { name: "Español" }).click();
    await expect(
      page.getByRole("link", { name: "Proveedores" }).first(),
    ).toBeVisible();

    await page.goto(`/assessments/${assessment.id}`);

    await expect(page.locator("h1")).toContainText(assessment.title);
    await expect(page.locator("h1")).toContainText(
      statusLabels[assessment.status] ?? assessment.status,
    );
    await expect(
      page.getByRole("link", { name: "Exportar CSV" }),
    ).toBeVisible();
    await expect(page.getByText("Respuestas", { exact: true })).toBeVisible();
  });

  test("translates the templates list and new template page", async ({
    page,
  }) => {
    await signInAsAdmin(page);

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Language" }).hover();
    await page.getByRole("menuitem", { name: "Español" }).click();
    await expect(
      page.getByRole("link", { name: "Proveedores" }).first(),
    ).toBeVisible();

    await page.goto("/templates");

    await expect(
      page.getByRole("heading", { level: 1, name: "Plantillas" }),
    ).toBeVisible();
    await expect(
      page.getByText("Crea y versiona cuestionarios de seguridad."),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Nueva plantilla" }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Importar" })).toBeVisible();

    await page.goto("/templates/new");

    await expect(
      page.getByRole("heading", { level: 1, name: "Nueva plantilla" }),
    ).toBeVisible();
    await expect(page.getByLabel("Nombre")).toBeVisible();
    await expect(page.getByLabel("Descripción")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Crear plantilla" }),
    ).toBeVisible();
  });

  test("translates the template builder and preview", async ({ page }) => {
    const template = await prisma.template.findFirst({
      where: { name: "E2E Template" },
    });
    if (!template) {
      throw new Error("The e2e template fixture was not created.");
    }

    await signInAsAdmin(page);

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Language" }).hover();
    await page.getByRole("menuitem", { name: "Español" }).click();
    await expect(
      page.getByRole("link", { name: "Proveedores" }).first(),
    ).toBeVisible();

    await page.goto(`/templates/${template.id}`);

    await expect(page.locator("h1")).toContainText("Publicada");
    await expect(
      page.getByRole("button", { name: "Crear nueva versión" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Esta versión está publicada y es de solo lectura. Crea una nueva versión para hacer cambios.",
      ),
    ).toBeVisible();
    await expect(page.getByText("Ocultar 3 preguntas")).toBeVisible();
    await expect(page.getByText("Sí / No", { exact: true })).toBeVisible();
    await expect(page.getByText("Obligatoria").first()).toBeVisible();

    await page.goto(`/templates/${template.id}/preview`);

    await expect(page.getByText(/Vista previa de solo lectura/)).toBeVisible();
    await expect(page.getByText("Sí", { exact: true }).first()).toBeVisible();
    await expect(
      page.getByPlaceholder("Respuesta de texto libre"),
    ).toBeVisible();
    await expect(page.getByText("Carga de archivo adjunto")).toBeVisible();
  });

  test("translates the template import flow", async ({ page }) => {
    const templateJson = JSON.stringify({
      name: "Plantilla E2E",
      description: "Prueba de importación",
      sections: [
        {
          title: "Acceso",
          questions: [
            {
              text: "¿Se exige MFA?",
              type: "YES_NO",
              riskWeight: "HIGH",
              required: true,
            },
            {
              text: "¿Existe una política?",
              type: "FREE_TEXT",
              riskWeight: "LOW",
              required: false,
            },
          ],
        },
      ],
    });

    await signInAsAdmin(page);

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Language" }).hover();
    await page.getByRole("menuitem", { name: "Español" }).click();
    await expect(
      page.getByRole("link", { name: "Proveedores" }).first(),
    ).toBeVisible();

    await page.goto("/templates/import");

    await expect(
      page.getByRole("heading", { level: 1, name: "Importar plantilla" }),
    ).toBeVisible();
    await expect(
      page.getByText("Sube un archivo JSON para crear una nueva plantilla."),
    ).toBeVisible();
    await expect(page.getByText("Importar plantilla desde JSON")).toBeVisible();
    await expect(page.getByRole("button", { name: "Plantilla" })).toBeVisible();

    await page.setInputFiles('input[type="file"]', {
      name: "template.json",
      mimeType: "application/json",
      buffer: Buffer.from(templateJson),
    });

    await expect(page.getByText("1 sección")).toBeVisible();
    await expect(page.getByText("2 preguntas")).toBeVisible();
    await expect(page.getByText("Sección", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Siguiente →" }).click();

    await expect(page.getByText(/Vas a importar la plantilla/)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Importar plantilla" }),
    ).toBeVisible();
  });

  test("translates the frameworks list, gaps and import pages", async ({
    page,
  }) => {
    await signInAsAdmin(page);

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Language" }).hover();
    await page.getByRole("menuitem", { name: "Español" }).click();
    await expect(
      page.getByRole("link", { name: "Proveedores" }).first(),
    ).toBeVisible();

    await page.goto("/frameworks");

    await expect(
      page.getByRole("heading", { level: 1, name: "Marcos" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Bibliotecas de controles usadas para asignar las respuestas del cuestionario a requisitos.",
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Importar marco" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Brechas de cobertura" }),
    ).toBeVisible();

    await page.goto("/frameworks/gaps");

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Brechas de cobertura de controles",
      }),
    ).toBeVisible();
    await expect(
      page.getByText(/Controles que no tienen preguntas asignadas/),
    ).toBeVisible();

    await page.goto("/frameworks/import");

    await expect(
      page.getByRole("heading", { level: 1, name: "Importar marco" }),
    ).toBeVisible();
    await expect(page.getByLabel("Nombre del marco")).toBeVisible();
    await expect(page.getByLabel("Versión")).toBeVisible();
    await expect(page.getByLabel("Archivo CSV")).toBeVisible();
    await expect(page.getByRole("button", { name: "Plantilla" })).toBeVisible();
  });

  test("translates the framework detail page", async ({ page }) => {
    const framework = await prisma.framework.findFirst({
      orderBy: { name: "asc" },
    });
    if (!framework) {
      throw new Error("The test database has no frameworks.");
    }

    await signInAsAdmin(page);

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Language" }).hover();
    await page.getByRole("menuitem", { name: "Español" }).click();
    await expect(
      page.getByRole("link", { name: "Proveedores" }).first(),
    ).toBeVisible();

    await page.goto(`/frameworks/${framework.id}`);

    await expect(page.locator("h1")).toContainText(framework.name);
    await expect(
      page.getByRole("link", { name: "Marcos" }).first(),
    ).toBeVisible();
    await expect(page.getByPlaceholder("Buscar controles…")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Eliminar marco" }),
    ).toBeVisible();
    await expect(page.getByText("Compartido").first()).toBeVisible();
  });

  test("translates the risk register", async ({ page }) => {
    await signInAsAdmin(page);

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Language" }).hover();
    await page.getByRole("menuitem", { name: "Español" }).click();
    await expect(
      page.getByRole("link", { name: "Proveedores" }).first(),
    ).toBeVisible();

    await page.goto("/risk-register");

    await expect(
      page.getByRole("heading", { level: 1, name: "Registro de riesgos" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Todos los hallazgos de tus proveedores en un solo lugar · ordenados por prioridad",
      ),
    ).toBeVisible();
    await expect(page.getByText("Hallazgos abiertos")).toBeVisible();
    await expect(
      page.getByText("Críticos abiertos", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Remediados")).toBeVisible();
    await expect(page.getByText("Riesgo aceptado").first()).toBeVisible();
    await expect(
      page.getByRole("combobox", {
        name: "Filtrar hallazgos por estado",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("combobox", {
        name: "Filtrar hallazgos por gravedad",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("combobox", {
        name: "Filtrar hallazgos por proveedor",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: "Ordenar hallazgos" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /Hallazgos/ })).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Responsabilidades del cliente/ }),
    ).toBeVisible();
    await expect(page.getByText("Cómo funcionan los hallazgos")).toBeVisible();
  });

  test("translates self-assessment", async ({ page }) => {
    await signInAsAdmin(page);

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Language" }).hover();
    await page.getByRole("menuitem", { name: "Español" }).click();
    await expect(
      page.getByRole("link", { name: "Proveedores" }).first(),
    ).toBeVisible();

    await page.goto("/self-assessment");

    await expect(
      page.getByRole("heading", { level: 1, name: "Autoevaluación" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Evalúa tu propia organización frente a marcos de cumplimiento usando el mismo portal de cuestionarios que tus proveedores.",
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Iniciar nueva evaluación" }),
    ).toBeVisible();

    await page.goto("/self-assessment/new");

    await expect(
      page.getByRole("heading", { level: 1, name: "Nueva autoevaluación" }),
    ).toBeVisible();
    await expect(page.getByLabel("Título")).toBeVisible();
    await expect(page.getByText("Plantilla del cuestionario")).toBeVisible();
    await expect(
      page.getByLabel("Fecha de vencimiento (opcional)"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Iniciar evaluación" }),
    ).toBeVisible();
  });

  test("translates admin general and appearance", async ({ page }) => {
    await signInAsAdmin(page);

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Language" }).hover();
    await page.getByRole("menuitem", { name: "Español" }).click();
    await expect(
      page.getByRole("link", { name: "Proveedores" }).first(),
    ).toBeVisible();

    await page.goto("/admin/general");

    await expect(
      page.getByRole("heading", { level: 1, name: "General" }),
    ).toBeVisible();
    await expect(
      page.getByText("Identidad de la organización mostrada en toda la app."),
    ).toBeVisible();
    await expect(page.getByText("Organización", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Nombre de la organización")).toBeVisible();
    await expect(page.getByLabel("Correo de soporte")).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: "Idioma predeterminado" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Guardar", exact: true }),
    ).toBeVisible();

    await page.goto("/admin/appearance");

    await expect(
      page.getByRole("heading", { level: 1, name: "Apariencia" }),
    ).toBeVisible();
    await expect(page.getByText("Logotipo", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Color principal", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Color secundario", { exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel("Radio de borde (px)")).toBeVisible();
    await expect(
      page.getByRole("group", { name: "Ancho de página" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Guardar apariencia" }),
    ).toBeVisible();
  });

  test("translates admin email, tracking, scoring and scheduling", async ({
    page,
  }) => {
    await signInAsAdmin(page);

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Language" }).hover();
    await page.getByRole("menuitem", { name: "Español" }).click();
    await expect(
      page.getByRole("link", { name: "Proveedores" }).first(),
    ).toBeVisible();

    await page.goto("/admin/email");

    await expect(
      page.getByRole("heading", { level: 1, name: "Correo" }),
    ).toBeVisible();
    await expect(page.getByText("SMTP", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Servidor SMTP")).toBeVisible();
    await expect(page.getByLabel("Puerto SMTP")).toBeVisible();
    await expect(page.getByLabel("Usuario SMTP")).toBeVisible();
    await expect(page.getByLabel("Contraseña SMTP")).toBeVisible();
    await expect(page.getByLabel("Dirección del remitente")).toBeVisible();
    await expect(page.getByLabel("Nombre del remitente")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Enviar prueba" }),
    ).toBeVisible();

    await page.goto("/admin/templates");

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Plantillas de correo",
      }),
    ).toBeVisible();
    await expect(
      page.getByText("Correo de invitación", { exact: true }).first(),
    ).toBeVisible();
    await expect(
      page.getByText("Vista previa de muestra en vivo"),
    ).toBeVisible();
    await expect(
      page.getByText("Enviar un correo electrónico de muestra"),
    ).toBeVisible();

    await page.goto("/admin/email-tracking");

    await expect(
      page.getByRole("heading", { level: 1, name: "Seguimiento de correos" }),
    ).toBeVisible();
    await expect(page.getByText("Retención", { exact: true })).toBeVisible();
    await expect(
      page.getByLabel("Retención del registro de correos (días)"),
    ).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: "Filtrar correos por estado" }),
    ).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: "Filtrar correos por tipo" }),
    ).toBeVisible();

    await page.goto("/admin/scoring");

    await expect(
      page.getByRole("heading", { level: 1, name: "Puntuación" }),
    ).toBeVisible();
    await expect(page.getByText("Pesos de riesgo (numéricos)")).toBeVisible();
    await expect(page.getByText("Umbrales RAG", { exact: true })).toBeVisible();
    await expect(page.getByText("Verde ≥", { exact: true })).toBeVisible();
    await expect(page.getByText("Ámbar ≥", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Guardar puntuación" }),
    ).toBeVisible();

    await page.goto("/admin/scheduling");

    await expect(
      page.getByRole("heading", { level: 1, name: "Programación" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Desplazamientos de recordatorio (días antes del vencimiento)",
      ),
    ).toBeVisible();
    await expect(page.getByText("Escalar después de (días)")).toBeVisible();
    await expect(
      page.getByText("Vencimiento predeterminado de la evaluación (días)"),
    ).toBeVisible();
    await expect(
      page.getByText("Programador integrado", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Guardar cambios" }),
    ).toBeVisible();
    await expect(page.getByText(/Última ejecución/)).toBeVisible();
  });

  test("translates admin storage, sign-in and rate limits", async ({
    page,
  }) => {
    await signInAsAdmin(page);

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Language" }).hover();
    await page.getByRole("menuitem", { name: "Español" }).click();
    await expect(
      page.getByRole("link", { name: "Proveedores" }).first(),
    ).toBeVisible();

    await page.goto("/admin/storage");
    await waitForAppHydrated(page);

    await expect(
      page.getByRole("heading", { level: 1, name: "Almacenamiento" }),
    ).toBeVisible();
    await expect(page.getByText("Proveedor de almacenamiento")).toBeVisible();
    await expect(
      page.getByRole("radio", { name: /Disco local/ }),
    ).toBeVisible();
    const s3Radio = page.getByRole("radio", { name: /Amazon S3/ });
    const azureRadio = page.getByRole("radio", { name: /Azure Blob/ });
    await s3Radio.check();
    await expect(page.getByLabel("Bucket", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Región", { exact: true })).toBeVisible();
    await expect(
      page.getByLabel("ID de clave de acceso", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("textbox", { name: /^Clave de acceso secreta/ }),
    ).toBeVisible();
    await expect(
      page.getByLabel("Nombre del contenedor", { exact: true }),
    ).toBeHidden();
    await azureRadio.check();
    await expect(
      page.getByLabel("Nombre del contenedor", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("textbox", { name: /^Cadena de conexión/ }),
    ).toBeVisible();
    await expect(page.getByLabel("Bucket", { exact: true })).toBeHidden();
    await expect(
      page.getByLabel("Tamaño máximo de archivo (MB)"),
    ).toBeVisible();
    await expect(
      page.getByText("Extensiones de archivo permitidas"),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Estado de almacenamiento" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Probar conexión de almacenamiento" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: "Guardar configuración de almacenamiento",
      }),
    ).toBeVisible();

    await page.goto("/admin/sign-in");

    await expect(
      page.getByRole("heading", { level: 1, name: "Inicio de sesión" }),
    ).toBeVisible();
    await expect(
      page.getByText("Microsoft Entra ID", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Google Workspace", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("OIDC personalizado", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Activado").first()).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Guardar SSO" }),
    ).toBeVisible();
    await expect(
      page.getByText("Acceso de emergencia", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByLabel("Límite de intentos de inicio de sesión (por minuto)"),
    ).toBeVisible();
    await expect(page.getByLabel("Cierre automático (minutos)")).toBeVisible();

    await page.goto("/admin/rate-limits");

    await expect(
      page.getByRole("heading", { level: 1, name: "Límites de velocidad" }),
    ).toBeVisible();
    await expect(
      page.getByLabel("Cargas de página del portal / min (por visitante)"),
    ).toBeVisible();
    await expect(
      page.getByLabel("Subidas de evidencia del portal / min (por visitante)"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Guardar límites de velocidad" }),
    ).toBeVisible();
  });

  test("translates admin API, webhooks and trust center", async ({ page }) => {
    await signInAsAdmin(page);

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Language" }).hover();
    await page.getByRole("menuitem", { name: "Español" }).click();
    await expect(
      page.getByRole("link", { name: "Proveedores" }).first(),
    ).toBeVisible();

    await page.goto("/admin/api");

    await expect(
      page.getByRole("heading", { level: 1, name: "API", exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Acceso a la API")).toBeVisible();
    await expect(page.getByText("Crear nueva clave")).toBeVisible();
    await expect(page.getByLabel("Nombre", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Acceso completo", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Crear clave" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Documentación de la API →" }),
    ).toBeVisible();

    await page.goto("/admin/webhooks");

    await expect(
      page.getByRole("heading", { level: 1, name: "Webhooks", exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/Endpoints de webhook/)).toBeVisible();
    await page.getByRole("button", { name: "Añadir endpoint" }).click();
    await expect(page.getByText("Nuevo webhook")).toBeVisible();
    await expect(page.getByLabel("Plataforma")).toBeVisible();
    await expect(page.getByText("Eventos", { exact: true })).toBeVisible();
    await expect(page.getByText("Evaluación enviada")).toBeVisible();
    await page.getByRole("button", { name: "Cancelar" }).click();

    await page.goto("/admin/trust-center");
    await expect(page).toHaveURL(/\/trust-center\?tab=settings$/);

    await expect(
      page.getByRole("heading", { level: 1, name: "Trust Center" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Gestiona la página pública en /trust y su configuración.",
      ),
    ).toBeVisible();
    await expect(page.getByLabel("Activar el Trust Center")).toBeVisible();
    await expect(page.getByLabel("Correo de contacto")).toBeVisible();
    await expect(
      page.getByLabel("Cargas de la página pública / min (por IP)"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Guardar Trust Center" }),
    ).toBeVisible();
  });

  test("translates admin users, roles, audit and health", async ({ page }) => {
    await signInAsAdmin(page);

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Language" }).hover();
    await page.getByRole("menuitem", { name: "Español" }).click();
    await expect(
      page.getByRole("link", { name: "Proveedores" }).first(),
    ).toBeVisible();

    await page.goto("/admin/users");

    await expect(
      page.getByRole("heading", { level: 1, name: "Usuarios" }),
    ).toBeVisible();
    await expect(
      page.getByText("Cuentas del personal", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Nuevo usuario" }).click();
    const userDialog = page.getByRole("dialog");
    await expect(userDialog.getByText("Añadir usuario")).toBeVisible();
    await expect(userDialog.getByLabel("Nombre")).toBeVisible();
    await expect(userDialog.getByLabel("Correo electrónico")).toBeVisible();
    await expect(userDialog.getByLabel("Contraseña")).toBeVisible();
    await expect(userDialog.getByLabel("Rol")).toBeVisible();
    await userDialog.getByRole("button", { name: "Cancelar" }).click();

    await page.goto("/admin/roles");

    await expect(
      page.getByRole("heading", { level: 1, name: "Roles", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Nuevo rol" }).click();
    const roleDialog = page.getByRole("dialog");
    await expect(roleDialog.getByLabel("Nombre")).toBeVisible();
    await expect(
      roleDialog.getByText("Seleccionar todos los permisos"),
    ).toBeVisible();
    await expect(
      roleDialog.getByText("Proveedores", { exact: true }),
    ).toBeVisible();
    await expect(
      roleDialog.getByText("Ver proveedores", { exact: true }),
    ).toBeVisible();
    await roleDialog.getByRole("button", { name: "Cancelar" }).click();

    await page.goto("/admin/audit");

    await expect(
      page.getByRole("heading", { level: 1, name: "Registro de auditoría" }),
    ).toBeVisible();
    await expect(page.getByText("Conservación", { exact: true })).toBeVisible();
    await expect(
      page.getByLabel("Conservación del registro de auditoría (días)"),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Filtrar" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Exportar" })).toBeVisible();
    await expect(
      page.getByRole("columnheader", { name: "Acción" }),
    ).toBeVisible();

    await page.goto("/admin/health");

    await expect(
      page.getByRole("heading", { level: 1, name: "Salud" }),
    ).toBeVisible();
    await expect(page.getByText("Aplicación", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Base de datos", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("En ejecución", { exact: true })).toBeVisible();
    await expect(page.getByText("Conectada", { exact: true })).toBeVisible();
  });

  test("translates the remaining workspace surfaces", async ({ page }) => {
    await signInAsAdmin(page);

    await page.getByRole("button", { name: "E2E Admin" }).click();
    await page.getByRole("menuitem", { name: "Language" }).hover();
    await page.getByRole("menuitem", { name: "Español" }).click();
    await expect(
      page.getByRole("link", { name: "Proveedores" }).first(),
    ).toBeVisible();

    await page.goto("/profile");

    await expect(
      page.getByRole("heading", { level: 1, name: "Perfil" }),
    ).toBeVisible();
    await expect(
      page.getByText("Datos de la cuenta", { exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel("Nombre")).toBeVisible();
    await expect(page.getByLabel("Correo electrónico")).toBeVisible();
    await expect(page.getByLabel("Contraseña actual")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Guardar cambios" }),
    ).toBeVisible();

    await page.goto("/vendors/bulk-send");
    const stepperList = page.locator('ol[data-slot="stepper-list"]');
    await expect(stepperList).toHaveAttribute("aria-label", /.+/);
    await expect(stepperList).not.toHaveAttribute(
      "aria-label",
      "Progress steps",
    );

    await expect(
      page.getByRole("heading", { level: 1, name: "Envío masivo" }),
    ).toBeVisible();
    await expect(page.getByText("Configurar", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Plantilla")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Siguiente →" }),
    ).toBeVisible();

    await page.goto("/vendors/import");

    await expect(
      page.getByRole("heading", { level: 1, name: "Importar proveedores" }),
    ).toBeVisible();
    await expect(
      page.getByText("Importar proveedores desde CSV"),
    ).toBeVisible();
    await expect(page.getByLabel("Archivo CSV")).toBeVisible();
    await expect(page.getByRole("button", { name: "Plantilla" })).toBeVisible();

    await page.goto("/vendors/compare");

    await expect(
      page.getByRole("heading", { level: 1, name: "Comparar proveedores" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Elige dos proveedores para comparar sus últimas evaluaciones completadas en paralelo.",
      ),
    ).toBeVisible();

    await page.goto("/trust-center");

    await expect(
      page.getByRole("heading", { level: 1, name: "Trust Center" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Insignias de cumplimiento" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Documentos de seguridad" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Subencargados" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Secciones personalizadas" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Añadir insignia" }),
    ).toBeVisible();
  });
});
