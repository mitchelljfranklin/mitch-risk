import { Buffer } from "node:buffer";

const baseUrl = (process.env.SMOKE_BASE_URL ?? "http://localhost:3000").replace(
  /\/+$/,
  "",
);
const adminEmail = process.env.SMOKE_ADMIN_EMAIL?.trim() ?? "";
const adminPassword = process.env.SMOKE_ADMIN_PASSWORD ?? "";
const expectedVersion = process.env.SMOKE_EXPECT_VERSION?.trim() ?? "";
const expectedCommit = process.env.SMOKE_EXPECT_COMMIT?.trim() ?? "";
const expectDemo = /^(1|true|yes)$/i.test(process.env.SMOKE_EXPECT_DEMO ?? "");
const cronSecret = process.env.SMOKE_CRON_SECRET ?? "";
const runCron = /^(1|true|yes)$/i.test(process.env.SMOKE_RUN_CRON ?? "");
const apiKey = process.env.SMOKE_API_KEY ?? "";
const blockedApiKey = process.env.SMOKE_BLOCKED_API_KEY ?? "";
const rateLimitedApiKey = process.env.SMOKE_RATE_LIMITED_API_KEY ?? "";

const failures = [];
let passed = 0;
let skipped = 0;

class CookieJar {
  cookies = new Map();

  update(headers) {
    const setCookies =
      typeof headers.getSetCookie === "function"
        ? headers.getSetCookie()
        : [headers.get("set-cookie")].filter(Boolean);
    for (const rawCookie of setCookies) {
      const pair = rawCookie.split(";", 1)[0];
      const separatorIndex = pair.indexOf("=");
      if (separatorIndex <= 0) continue;
      const name = pair.slice(0, separatorIndex).trim();
      const value = pair.slice(separatorIndex + 1).trim();
      if (value.length === 0) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, value);
      }
    }
  }

  header() {
    return [...this.cookies.entries()]
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
  }
}

const jar = new CookieJar();

async function request(path, options = {}) {
  const url = path.startsWith("http") ? path : `${baseUrl}${path}`;
  const headers = new Headers(options.headers);
  const useCookies = options.cookies !== false;
  if (useCookies) {
    const cookieHeader = jar.header();
    if (cookieHeader) headers.set("cookie", cookieHeader);
  }
  const response = await fetch(url, {
    method: options.method ?? "GET",
    headers,
    body: options.body,
    redirect: options.redirect ?? "manual",
    signal: AbortSignal.timeout(options.timeoutMs ?? 30_000),
  });
  if (useCookies) jar.update(response.headers);
  return response;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function assertStatus(response, expected, label) {
  assert(
    response.status === expected,
    `${label}: expected HTTP ${expected}, got ${response.status}`,
  );
}

async function assertJsonError(response, expectedStatus, expectedError) {
  assertStatus(response, expectedStatus, "error response");
  const contentType = response.headers.get("content-type") ?? "";
  assert(
    contentType.includes("application/json"),
    `expected JSON error envelope, got ${contentType || "no content-type"}`,
  );
  const body = await response.json();
  assert(
    body && typeof body.error === "string",
    "expected JSON envelope with an error string",
  );
  if (expectedError) {
    assert(
      body.error === expectedError,
      `expected error "${expectedError}", got "${body.error}"`,
    );
  }
  return body;
}

async function check(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (error) {
    failures.push({
      name,
      message: error instanceof Error ? error.message : String(error),
    });
    console.error(
      `FAIL  ${name}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

function skip(name, reason) {
  skipped += 1;
  console.log(`SKIP  ${name} (${reason})`);
}

async function assertPdf(path) {
  const response = await request(path);
  assertStatus(response, 200, path);
  const contentType = response.headers.get("content-type") ?? "";
  assert(
    contentType.includes("application/pdf"),
    `${path}: expected application/pdf, got ${contentType}`,
  );
  const bytes = Buffer.from(await response.arrayBuffer());
  assert(
    bytes.subarray(0, 4).toString("ascii") === "%PDF",
    `${path}: response is not a PDF`,
  );
}

async function assertCsv(path, marker) {
  const response = await request(path);
  assertStatus(response, 200, path);
  const contentType = response.headers.get("content-type") ?? "";
  assert(
    contentType.includes("text/csv"),
    `${path}: expected text/csv, got ${contentType}`,
  );
  const bytes = new Uint8Array(await response.arrayBuffer());
  assert(
    bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf,
    `${path}: missing UTF-8 BOM`,
  );
  const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
  assert(text.includes(marker), `${path}: missing marker "${marker}"`);
  return text;
}

async function signIn() {
  const csrfResponse = await request("/api/auth/csrf");
  assertStatus(csrfResponse, 200, "csrf");
  const { csrfToken } = await csrfResponse.json();
  assert(
    typeof csrfToken === "string" && csrfToken.length > 0,
    "missing csrfToken",
  );

  const form = new URLSearchParams({
    csrfToken,
    email: adminEmail,
    password: adminPassword,
    callbackUrl: `${baseUrl}/dashboard`,
  });
  const loginResponse = await request("/api/auth/callback/credentials", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: form,
  });
  assert(
    loginResponse.status === 302 || loginResponse.status === 303,
    `login failed with HTTP ${loginResponse.status}`,
  );

  const sessionResponse = await request("/api/auth/session");
  assertStatus(sessionResponse, 200, "session");
  const session = await sessionResponse.json();
  assert(
    typeof session?.user?.email === "string" &&
      session.user.email.toLowerCase() === adminEmail.toLowerCase(),
    "session was not established for the supplied admin email",
  );
  return session;
}

console.log(`Smoke testing ${baseUrl}`);

await check("GET /api/health returns ok JSON", async () => {
  const response = await request("/api/health", { cookies: false });
  assertStatus(response, 200, "/api/health");
  const body = await response.json();
  assert(
    body.status === "ok",
    `unexpected health body ${JSON.stringify(body)}`,
  );
});

await check("GET /login serves the login page", async () => {
  const response = await request("/login", { cookies: false });
  assertStatus(response, 200, "/login");
  const contentType = response.headers.get("content-type") ?? "";
  assert(
    contentType.includes("text/html"),
    `unexpected content-type ${contentType}`,
  );
});

await check("unauthenticated API endpoints return JSON 401", async () => {
  const body = await assertJsonError(
    await request("/api/docs", { cookies: false }),
    401,
    "Unauthorized",
  );
  assert(body.error === "Unauthorized", "unexpected docs error");
  await assertJsonError(
    await request("/api/v1/vendors", { cookies: false }),
    401,
    "Unauthorized",
  );
  await assertJsonError(
    await request("/api/files/not-a-real-evidence-id", { cookies: false }),
    401,
    "Unauthorized",
  );
  await assertJsonError(
    await request("/api/attachments/not-a-real-attachment-id", {
      cookies: false,
    }),
    401,
    "Unauthorized",
  );
  await assertJsonError(
    await request("/api/settings/email-preview", { cookies: false }),
    401,
    "Unauthorized",
  );
});

await check(
  "GET /api/cron/run rejects a missing secret with JSON 401",
  async () => {
    await assertJsonError(
      await request("/api/cron/run", { cookies: false }),
      401,
      "Unauthorized",
    );
  },
);

await check("missing public trust document returns JSON 404", async () => {
  await assertJsonError(
    await request("/api/trust/documents/not-a-real-document", {
      cookies: false,
    }),
    404,
    "Not found",
  );
});

if (!adminEmail || !adminPassword) {
  skip(
    "authenticated browser/session checks",
    "set SMOKE_ADMIN_EMAIL and SMOKE_ADMIN_PASSWORD",
  );
} else {
  let signedIn = false;
  await check("admin credentials sign in and establish a session", async () => {
    await signIn();
    signedIn = true;
  });

  if (signedIn) {
    await check("authenticated dashboard and health pages render", async () => {
      const dashboard = await request("/dashboard", { redirect: "follow" });
      assertStatus(dashboard, 200, "/dashboard");
      const dashboardHtml = await dashboard.text();
      assert(
        dashboard.url.endsWith("/dashboard"),
        `dashboard redirected unexpectedly to ${dashboard.url}`,
      );
      assert(dashboardHtml.includes("<html"), "dashboard response is not HTML");

      const health = await request("/admin/health", { redirect: "follow" });
      assertStatus(health, 200, "/admin/health");
      const healthHtml = await health.text();
      if (expectedVersion) {
        assert(
          healthHtml.includes(expectedVersion),
          `health page does not show expected version ${expectedVersion}`,
        );
      }
      if (expectedCommit) {
        assert(
          healthHtml.includes(expectedCommit),
          `health page does not show expected commit ${expectedCommit}`,
        );
      }
    });

    await check("OpenAPI docs render for api:manage", async () => {
      const response = await request("/api/docs");
      assertStatus(response, 200, "/api/docs");
      const spec = await response.json();
      assert(
        Array.isArray(spec.servers) &&
          typeof spec.servers[0]?.url === "string" &&
          spec.servers[0].url.endsWith("/api"),
        "OpenAPI server URL does not end with /api",
      );
      for (const path of ["/v1/vendors", "/v1/dashboard", "/v1/assessments"]) {
        assert(spec.paths?.[path], `OpenAPI spec is missing ${path}`);
      }
    });

    let firstVendorId = "";
    let firstAssessmentId = "";
    let vendorListBody = null;

    await check(
      "dashboard and vendor APIs return expected shapes",
      async () => {
        const dashboardResponse = await request("/api/v1/dashboard");
        assertStatus(dashboardResponse, 200, "/api/v1/dashboard");
        const dashboard = await dashboardResponse.json();
        assert(
          typeof dashboard.vendorCount === "number" &&
            Array.isArray(dashboard.vendors) &&
            dashboard.attentionBreakdown &&
            typeof dashboard.attentionBreakdown === "object",
          "dashboard response is missing expected fields",
        );
        if (expectDemo) {
          assert(
            dashboard.vendorCount >= 50,
            `expected demo vendorCount >= 50, got ${dashboard.vendorCount}`,
          );
          assert(
            dashboard.vendors.length >= 50,
            `expected at least 50 demo vendor rows, got ${dashboard.vendors.length}`,
          );
        }

        const vendorsResponse = await request(
          "/api/v1/vendors?pageSize=3&sort=name",
        );
        assertStatus(vendorsResponse, 200, "/api/v1/vendors");
        vendorListBody = await vendorsResponse.json();
        assert(
          Array.isArray(vendorListBody.entries) &&
            typeof vendorListBody.totalCount === "number",
          "vendor list response is missing expected fields",
        );
        if (expectDemo) {
          assert(
            vendorListBody.totalCount >= 50,
            `expected demo totalCount >= 50, got ${vendorListBody.totalCount}`,
          );
          assert(
            vendorListBody.entries.length === 3,
            `expected 3 vendor entries, got ${vendorListBody.entries.length}`,
          );
        }
        firstVendorId = vendorListBody.entries?.[0]?.id ?? "";

        const findingsResponse = await request("/api/v1/findings?pageSize=2");
        assertStatus(findingsResponse, 200, "/api/v1/findings");
        const findings = await findingsResponse.json();
        assert(
          Array.isArray(findings.entries) &&
            typeof findings.totalCount === "number",
          "findings response is missing expected fields",
        );
      },
    );

    if (firstVendorId) {
      await check(
        "vendor detail includes current fields without storage keys",
        async () => {
          const response = await request(`/api/v1/vendors/${firstVendorId}`);
          assertStatus(response, 200, `/api/v1/vendors/${firstVendorId}`);
          const vendor = await response.json();
          assert(
            Array.isArray(vendor.attachments) &&
              Array.isArray(vendor.assessments) &&
              Array.isArray(vendor.history) &&
              "owner" in vendor &&
              "serviceDescription" in vendor &&
              "dataSensitivity" in vendor &&
              "contractRenewalDate" in vendor,
            "vendor detail is missing expected fields",
          );
          assert(
            !JSON.stringify(vendor).includes("storageKey"),
            "vendor detail leaked a storage key",
          );
        },
      );

      await check("vendor CSV export includes BOM and summary", async () => {
        await assertCsv(`/api/v1/vendors/${firstVendorId}/export`, "Vendor:");
      });
    }

    await check("assessments list/detail/export work", async () => {
      const listResponse = await request("/api/v1/assessments?pageSize=2");
      assertStatus(listResponse, 200, "/api/v1/assessments");
      const list = await listResponse.json();
      assert(Array.isArray(list.entries), "assessment list missing entries");
      if (expectDemo) {
        assert(list.totalCount >= 1, "expected at least one demo assessment");
      }
      firstAssessmentId = list.entries?.[0]?.id ?? "";
      if (!firstAssessmentId) return;
      assert(
        "recurrence" in list.entries[0] && "vendorId" in list.entries[0],
        "assessment list entry is missing current fields",
      );

      const detailResponse = await request(
        `/api/v1/assessments/${firstAssessmentId}`,
      );
      assertStatus(
        detailResponse,
        200,
        `/api/v1/assessments/${firstAssessmentId}`,
      );
      const detail = await detailResponse.json();
      assert(
        Array.isArray(detail.questions) &&
          Array.isArray(detail.evidence) &&
          Array.isArray(detail.comments) &&
          Array.isArray(detail.findings),
        "assessment detail is missing expected collections",
      );
      assert(
        detail.comments.every((comment) => !comment.parentId),
        "assessment detail returned a reply as a top-level comment",
      );

      await assertCsv(
        `/api/assessments/${firstAssessmentId}/export`,
        "Assessment:",
      );
    });

    await check(
      "frameworks detail exposes shared-responsibility flags",
      async () => {
        const listResponse = await request("/api/v1/frameworks");
        assertStatus(listResponse, 200, "/api/v1/frameworks");
        const frameworks = await listResponse.json();
        assert(
          Array.isArray(frameworks) && frameworks.length > 0,
          "framework list is empty",
        );
        const detailResponse = await request(
          `/api/v1/frameworks/${frameworks[0].id}`,
        );
        assertStatus(detailResponse, 200, "framework detail");
        const detail = await detailResponse.json();
        assert(
          Array.isArray(detail.controls) && detail.controls.length > 0,
          "framework detail has no controls",
        );
        assert(
          typeof detail.controls[0].isSharedResponsibility === "boolean",
          "framework control is missing isSharedResponsibility",
        );
      },
    );

    await check(
      "template JSON export includes re-importable question IDs",
      async () => {
        const response = await request(
          "/api/templates/starter-iso-27001/export",
        );
        assertStatus(response, 200, "/api/templates/starter-iso-27001/export");
        const contentType = response.headers.get("content-type") ?? "";
        assert(
          contentType.includes("application/json"),
          "template export is not JSON",
        );
        const disposition = response.headers.get("content-disposition") ?? "";
        assert(
          disposition.includes("filename*=UTF-8''"),
          "template export is missing RFC 5987 filename",
        );
        const template = await response.json();
        assert(
          Array.isArray(template.sections) &&
            typeof template.sections[0]?.questions?.[0]?.id === "string",
          "template export is missing question IDs",
        );
      },
    );

    await check("audit API returns recent audit entries", async () => {
      const response = await request("/api/v1/audit?pageSize=5");
      assertStatus(response, 200, "/api/v1/audit");
      const body = await response.json();
      assert(
        Array.isArray(body.entries) && body.totalCount > 0,
        "audit response is empty or malformed",
      );
      assert(
        body.entries.some((entry) => entry.action === "LOGIN"),
        "recent audit entries do not include LOGIN",
      );
    });

    await check("PDF reports generate for an admin session", async () => {
      await assertPdf("/api/dashboard/report");
      await assertPdf("/api/reports/risk-register");
      await assertPdf("/api/reports/obligations");
      await assertPdf("/api/reports/frameworks");
      await assertPdf("/api/reports/assessment-operations");
      if (firstVendorId) {
        await assertPdf(`/api/vendors/${firstVendorId}/report`);
      }
    });

    await check(
      "session media routes are exempt from the API session limiter",
      async () => {
        for (let attempt = 0; attempt < 35; attempt++) {
          const response = await request("/api/files/not-a-real-evidence-id");
          assertStatus(response, 404, "media route");
        }
      },
    );
  }
}

if (apiKey) {
  await check("API key authenticates a vendor request", async () => {
    const response = await request("/api/v1/vendors?pageSize=1", {
      cookies: false,
      headers: { authorization: `Bearer ${apiKey}` },
    });
    assertStatus(response, 200, "API key vendors");
    const body = await response.json();
    assert(Array.isArray(body.entries), "API key list missing entries");
  });
} else {
  skip("API key authenticated request", "SMOKE_API_KEY not set");
}

if (blockedApiKey) {
  await check("IP-blocked API key is rejected", async () => {
    const response = await request("/api/v1/vendors?pageSize=1", {
      cookies: false,
      headers: { authorization: `Bearer ${blockedApiKey}` },
    });
    await assertJsonError(response, 401, "Unauthorized");
  });
}

if (rateLimitedApiKey) {
  await check(
    "API key custom rate limit returns 429 with Retry-After",
    async () => {
      let sawRateLimit = false;
      for (let attempt = 0; attempt < 5; attempt++) {
        const response = await request("/api/v1/vendors?pageSize=1", {
          cookies: false,
          headers: { authorization: `Bearer ${rateLimitedApiKey}` },
        });
        if (response.status === 429) {
          const retryAfter = response.headers.get("retry-after");
          assert(
            retryAfter !== null &&
              /^\d+$/.test(retryAfter) &&
              Number(retryAfter) > 0,
            `429 response has invalid Retry-After ${retryAfter}`,
          );
          await assertJsonError(response, 429, "Too many requests");
          sawRateLimit = true;
          break;
        }
        assertStatus(response, 200, "rate-limited key before limit");
      }
      assert(sawRateLimit, "API key never hit its configured rate limit");
    },
  );
}

if (cronSecret && runCron) {
  await check("authorized cron trigger returns job counters", async () => {
    const response = await request("/api/cron/run", {
      cookies: false,
      headers: { "x-cron-secret": cronSecret },
    });
    assertStatus(response, 200, "/api/cron/run");
    const body = await response.json();
    assert(
      typeof body.reminders === "number" &&
        typeof body.escalations === "number" &&
        typeof body.recurrences === "number",
      "cron response is missing counters",
    );
  });
} else if (cronSecret) {
  skip("authorized cron trigger", "SMOKE_RUN_CRON is not enabled");
}

console.log(
  `\nSmoke summary: ${passed} passed, ${skipped} skipped, ${failures.length} failed`,
);
if (failures.length > 0) {
  for (const failure of failures) {
    console.error(`- ${failure.name}: ${failure.message}`);
  }
  process.exit(1);
}
