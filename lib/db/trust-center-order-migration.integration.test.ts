import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

import { Client } from "pg";
import { describe, expect, it } from "vitest";

const migrationSql = readFileSync(
  "prisma/migrations/20261230070000_normalize_trust_center_sort_order/migration.sql",
  "utf8",
);

const tables = [
  "trust_center_badges",
  "trust_center_documents",
  "trust_center_subprocessors",
  "trust_center_sections",
];

describe("trust center sort order migration", () => {
  it("normalizes tied and gapped sort orders by createdAt and id", async () => {
    const schema = `trust_center_order_migration_${randomUUID().replace(/-/g, "")}`;
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    let migrationTransactionOpen = false;
    try {
      await client.query(`SET TIME ZONE 'UTC'`);
      await client.query(`CREATE SCHEMA "${schema}"`);
      await client.query(`SET search_path TO "${schema}"`);

      for (const table of tables) {
        await client.query(`
          CREATE TABLE "${table}" (
            "id" TEXT NOT NULL PRIMARY KEY,
            "sortOrder" INTEGER NOT NULL DEFAULT 0,
            "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
          );
        `);
        await client.query(
          `
            INSERT INTO "${table}" ("id", "sortOrder", "createdAt") VALUES
              ('late', 5, '2026-01-03T00:00:00Z'),
              ('tie-b', 5, '2026-01-01T00:00:00Z'),
              ('tie-a', 5, '2026-01-01T00:00:00Z'),
              ('zero', 0, '2026-01-02T00:00:00Z');
          `,
        );
      }

      await client.query("BEGIN");
      migrationTransactionOpen = true;
      await client.query(migrationSql);
      await client.query("COMMIT");
      migrationTransactionOpen = false;

      for (const table of tables) {
        const rows = await client.query<{ id: string; sortOrder: number }>(
          `
            SELECT "id", "sortOrder"
            FROM "${table}"
            ORDER BY "sortOrder" ASC
          `,
        );
        expect(rows.rows).toEqual([
          { id: "zero", sortOrder: 0 },
          { id: "tie-a", sortOrder: 1 },
          { id: "tie-b", sortOrder: 2 },
          { id: "late", sortOrder: 3 },
        ]);
      }
    } finally {
      if (migrationTransactionOpen) {
        await client.query("ROLLBACK").catch(() => undefined);
      }
      await client
        .query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
        .catch(() => undefined);
      await client.end();
    }
  });
});
