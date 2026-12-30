import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

import { Client } from "pg";
import { describe, expect, it } from "vitest";

const migrationSql = readFileSync(
  "prisma/migrations/20261230090000_portal_token_expiry_grace/migration.sql",
  "utf8",
);

describe("portal token expiry grace migration", () => {
  it("extends only expired backfilled active portal links by a 30-day grace window", async () => {
    const schema = `portal_token_grace_${randomUUID().replace(/-/g, "")}`;
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    let migrationTransactionOpen = false;
    try {
      await client.query(`SET TIME ZONE 'UTC'`);
      await client.query(`CREATE SCHEMA "${schema}"`);
      await client.query(`SET search_path TO "${schema}"`);
      await client.query(`
        CREATE TABLE "assessments" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "status" TEXT NOT NULL,
          "accessToken" TEXT,
          "tokenHash" TEXT,
          "tokenExpiresAt" TIMESTAMP(3),
          "sentAt" TIMESTAMP(3),
          "createdAt" TIMESTAMP(3) NOT NULL
        );
      `);
      await client.query(`
        INSERT INTO "assessments" (
          "id", "status", "accessToken", "tokenHash",
          "tokenExpiresAt", "sentAt", "createdAt"
        ) VALUES
          (
            'legacy-sent', 'IN_PROGRESS', 'encrypted', 'hash',
            CURRENT_TIMESTAMP - INTERVAL '60 days',
            CURRENT_TIMESTAMP - INTERVAL '90 days',
            CURRENT_TIMESTAMP - INTERVAL '91 days'
          ),
          (
            'legacy-created-fallback', 'SENT', 'encrypted', 'hash',
            CURRENT_TIMESTAMP - INTERVAL '40 days',
            NULL,
            CURRENT_TIMESTAMP - INTERVAL '70 days'
          ),
          (
            'legacy-token-hash-only', 'IN_PROGRESS', NULL, 'hash',
            CURRENT_TIMESTAMP - INTERVAL '35 days',
            CURRENT_TIMESTAMP - INTERVAL '65 days',
            CURRENT_TIMESTAMP - INTERVAL '66 days'
          ),
          (
            'legacy-future', 'SENT', 'encrypted', 'hash',
            CURRENT_TIMESTAMP + INTERVAL '20 days',
            CURRENT_TIMESTAMP - INTERVAL '10 days',
            CURRENT_TIMESTAMP - INTERVAL '11 days'
          ),
          (
            'normal-expired', 'IN_PROGRESS', 'encrypted', 'hash',
            CURRENT_TIMESTAMP - INTERVAL '10 days' + INTERVAL '1 minute',
            CURRENT_TIMESTAMP - INTERVAL '40 days',
            CURRENT_TIMESTAMP - INTERVAL '41 days'
          ),
          (
            'submitted-old', 'SUBMITTED', 'encrypted', 'hash',
            CURRENT_TIMESTAMP - INTERVAL '30 days',
            CURRENT_TIMESTAMP - INTERVAL '60 days',
            CURRENT_TIMESTAMP - INTERVAL '61 days'
          ),
          (
            'revoked-old', 'SENT', NULL, NULL,
            CURRENT_TIMESTAMP - INTERVAL '30 days',
            CURRENT_TIMESTAMP - INTERVAL '60 days',
            CURRENT_TIMESTAMP - INTERVAL '61 days'
          );
      `);

      const before = await client.query<{
        id: string;
        tokenExpiresAt: string | null;
      }>(
        `SELECT "id", to_char("tokenExpiresAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS "tokenExpiresAt" FROM "assessments" ORDER BY "id"`,
      );
      const beforeById = new Map(
        before.rows.map((row) => [row.id, row.tokenExpiresAt]),
      );

      for (let run = 0; run < 2; run++) {
        await client.query("BEGIN");
        migrationTransactionOpen = true;
        await client.query(migrationSql);
        await client.query("COMMIT");
        migrationTransactionOpen = false;
      }

      const after = await client.query<{
        id: string;
        tokenExpiresAt: string | null;
        diffDays: string | null;
      }>(
        `
          SELECT
            "id",
            to_char("tokenExpiresAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS "tokenExpiresAt",
            EXTRACT(
              EPOCH FROM (
                "tokenExpiresAt" - (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
              )
            ) / 86400 AS "diffDays"
          FROM "assessments"
          ORDER BY "id"
        `,
      );
      const afterById = new Map(after.rows.map((row) => [row.id, row]));

      for (const id of [
        "legacy-sent",
        "legacy-created-fallback",
        "legacy-token-hash-only",
      ]) {
        const diffDays = Number(afterById.get(id)?.diffDays);
        expect(diffDays, id).toBeGreaterThan(29.9);
        expect(diffDays, id).toBeLessThan(30.1);
      }

      for (const id of [
        "legacy-future",
        "normal-expired",
        "submitted-old",
        "revoked-old",
      ]) {
        expect(afterById.get(id)?.tokenExpiresAt, id).toBe(beforeById.get(id));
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
