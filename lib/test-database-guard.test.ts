import { describe, expect, it } from "vitest";

import {
  extractDatabaseName,
  looksLikeTestDatabase,
} from "@/lib/test-database-guard";

describe("test database guard", () => {
  it("extracts the database name from a PostgreSQL URL", () => {
    expect(
      extractDatabaseName(
        "postgresql://mitch:mitch@localhost:5432/mitch_risk_test?schema=public",
      ),
    ).toBe("mitch_risk_test");
    expect(
      extractDatabaseName("postgres://user:pass@db.internal:5432/My%20Test_DB"),
    ).toBe("My Test_DB");
    expect(
      extractDatabaseName(
        "postgresql:///mitch_risk_test?host=/var/run/postgresql",
      ),
    ).toBe("mitch_risk_test");
  });

  it("rejects missing, malformed, and non-Postgres URLs", () => {
    expect(extractDatabaseName("")).toBeNull();
    expect(extractDatabaseName("not a url")).toBeNull();
    expect(extractDatabaseName("https://localhost/test")).toBeNull();
    expect(
      extractDatabaseName("postgresql://user:pass@localhost:5432/"),
    ).toBeNull();
  });

  it("accepts URLs only when the database name has a test token", () => {
    expect(
      looksLikeTestDatabase(
        "postgresql://user:pass@localhost:5432/mitch_risk_test?schema=public",
      ),
    ).toBe(true);
    expect(
      looksLikeTestDatabase(
        "postgresql://user:pass@localhost:5432/mitch_risk_verify_test?schema=public",
      ),
    ).toBe(true);
    expect(
      looksLikeTestDatabase(
        "postgresql://user:pass@localhost:5432/test?schema=public",
      ),
    ).toBe(true);
    expect(
      looksLikeTestDatabase(
        "postgresql://user:pass@localhost:5432/mitch_risk_test2?schema=public",
      ),
    ).toBe(false);
    expect(
      looksLikeTestDatabase(
        "postgresql://user:pass@localhost:5432/prod_db?schema=test",
      ),
    ).toBe(false);
    expect(
      looksLikeTestDatabase(
        "postgresql://user:pass@localhost:5432/%74est_db?schema=public",
      ),
    ).toBe(false);
    expect(
      looksLikeTestDatabase(
        "postgresql://user:pass@localhost:5432/test-prod?schema=public",
      ),
    ).toBe(false);
    expect(
      looksLikeTestDatabase(
        "postgresql://user:pass@localhost:5432/test_env_prod?schema=public",
      ),
    ).toBe(false);
  });

  it("rejects database names that merely contain the substring test", () => {
    expect(
      looksLikeTestDatabase(
        "postgresql://user:pass@localhost:5432/latest_prod?schema=public",
      ),
    ).toBe(false);
    expect(
      looksLikeTestDatabase(
        "postgresql://user:pass@localhost:5432/contest_db?schema=public",
      ),
    ).toBe(false);
    expect(
      looksLikeTestDatabase(
        "postgresql://user:pass@localhost:5432/prodtest?schema=public",
      ),
    ).toBe(false);
    expect(
      looksLikeTestDatabase(
        "postgresql://user:pass@localhost:5432/testing?schema=public",
      ),
    ).toBe(false);
    expect(
      looksLikeTestDatabase(
        "postgresql://user:pass@localhost:5432/testimony?schema=public",
      ),
    ).toBe(false);
  });

  it("does not treat test in password or host as a test database", () => {
    expect(
      looksLikeTestDatabase(
        "postgresql://user:testpass@localhost:5432/prod_db?schema=public",
      ),
    ).toBe(false);
    expect(
      looksLikeTestDatabase(
        "postgresql://user:pass@test-host.example.com:5432/prod_db?schema=public",
      ),
    ).toBe(false);
    expect(
      looksLikeTestDatabase(
        "postgresql://test:test@localhost:5432/mitch_risk?schema=test",
      ),
    ).toBe(false);
  });
});
