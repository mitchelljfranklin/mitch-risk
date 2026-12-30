import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

import { Client } from "pg";
import { describe, expect, it } from "vitest";

const migrationSql = readFileSync(
  "prisma/migrations/20261230080000_preserve_duplicate_null_cert_responsibility_actions/migration.sql",
  "utf8",
);

type ActionRow = {
  id: string;
  status: string;
  notes: string | null;
  assignedToId: string | null;
  completedAt: string | null;
  updatedAt: string;
};

describe("null-certification responsibility action dedupe migration", () => {
  it("keeps advanced state, merges notes/assignments, and re-links attachments", async () => {
    const schema = `responsibility_migration_${randomUUID().replace(/-/g, "")}`;
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    let migrationTransactionOpen = false;
    try {
      await client.query(`SET TIME ZONE 'UTC'`);
      await client.query(`CREATE SCHEMA "${schema}"`);
      await client.query(`SET search_path TO "${schema}"`);
      await client.query(`
        CREATE TYPE "CustomerResponsibilityStatus" AS ENUM (
          'PENDING',
          'IN_PROGRESS',
          'COMPLETED',
          'NOT_APPLICABLE'
        );
        CREATE TABLE "customer_responsibility_actions" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "vendorId" TEXT NOT NULL,
          "certificationId" TEXT,
          "controlCode" TEXT NOT NULL,
          "frameworkName" TEXT NOT NULL,
          "controlTitle" TEXT NOT NULL,
          "status" "CustomerResponsibilityStatus" NOT NULL DEFAULT 'PENDING',
          "assignedToId" TEXT,
          "notes" TEXT,
          "completedAt" TIMESTAMP(3),
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL
        );
        CREATE TABLE "attachments" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "entityType" TEXT NOT NULL,
          "entityId" TEXT NOT NULL,
          "storageKey" TEXT NOT NULL
        );
      `);

      await client.query(
        `
          INSERT INTO "customer_responsibility_actions" (
            "id", "vendorId", "certificationId", "controlCode",
            "frameworkName", "controlTitle", "status", "assignedToId",
            "notes", "completedAt", "createdAt", "updatedAt"
          ) VALUES
            (
              'old-pending', 'vendor-1', NULL, 'A.5.1',
              'ISO 27001', 'Old title', 'PENDING', 'user-1',
              'First note', NULL,
              '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z'
            ),
            (
              'middle-progress', 'vendor-1', NULL, 'A.5.1',
              'ISO 27001', 'Middle title', 'IN_PROGRESS', 'user-2',
              'Middle note', NULL,
              '2026-01-02T00:00:00Z', '2026-01-03T00:00:00Z'
            ),
            (
              'latest-completed', 'vendor-1', NULL, 'A.5.1',
              'ISO 27001', 'Completed title', 'COMPLETED', NULL,
              'First note', '2026-01-06T00:00:00Z',
              '2026-01-03T00:00:00Z', '2026-01-05T00:00:00Z'
            ),
            (
              'tie-old', 'vendor-1', NULL, 'A.5.2',
              'ISO 27001', 'Tie old', 'IN_PROGRESS', 'user-3',
              NULL, NULL,
              '2026-01-04T00:00:00Z', '2026-01-06T00:00:00Z'
            ),
            (
              'tie-new', 'vendor-1', NULL, 'A.5.2',
              'ISO 27001', 'Tie new', 'IN_PROGRESS', NULL,
              'Second note', NULL,
              '2026-01-05T00:00:00Z', '2026-01-07T00:00:00Z'
            ),
            (
              'cert-scoped', 'vendor-1', 'cert-1', 'A.5.1',
              'ISO 27001', 'Cert scoped', 'PENDING', NULL,
              'Keep cert action', NULL,
              '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'
            );
          INSERT INTO "attachments" (
            "id", "entityType", "entityId", "storageKey"
          ) VALUES
            (
              'att-survivor', 'CustomerResponsibilityAction',
              'latest-completed', 'mitch-risk/test/survivor.pdf'
            ),
            (
              'att-duplicate', 'CustomerResponsibilityAction',
              'middle-progress', 'mitch-risk/test/duplicate.pdf'
            ),
            (
              'att-other-type', 'VendorCertification',
              'middle-progress', 'mitch-risk/test/certification.pdf'
            );
        `,
      );

      await client.query("BEGIN");
      migrationTransactionOpen = true;
      await client.query(migrationSql);
      await client.query("COMMIT");
      migrationTransactionOpen = false;

      const actions = await client.query<ActionRow>(
        `
          SELECT
            "id",
            "status",
            "notes",
            "assignedToId",
            to_char("completedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS "completedAt",
            to_char("updatedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS') AS "updatedAt"
          FROM "customer_responsibility_actions"
          ORDER BY "id" ASC
        `,
      );
      expect(actions.rows.map((row) => row.id)).toEqual([
        "cert-scoped",
        "latest-completed",
        "tie-new",
      ]);

      const completed = actions.rows.find(
        (row) => row.id === "latest-completed",
      );
      expect(completed?.status).toBe("COMPLETED");
      expect(completed?.notes).toBe("First note\n\nMiddle note");
      expect(completed?.assignedToId).toBe("user-2");
      expect(completed?.completedAt).toBe("2026-01-06T00:00:00.000");
      expect(completed?.updatedAt).toBe("2026-01-05T00:00:00.000");

      const tieWinner = actions.rows.find((row) => row.id === "tie-new");
      expect(tieWinner?.status).toBe("IN_PROGRESS");
      expect(tieWinner?.notes).toBe("Second note");
      expect(tieWinner?.assignedToId).toBe("user-3");

      const certScoped = actions.rows.find((row) => row.id === "cert-scoped");
      expect(certScoped?.notes).toBe("Keep cert action");

      const attachments = await client.query<{
        id: string;
        entityId: string;
      }>(
        `
          SELECT "id", "entityId"
          FROM "attachments"
          ORDER BY "id" ASC
        `,
      );
      expect(attachments.rows).toEqual([
        { id: "att-duplicate", entityId: "latest-completed" },
        { id: "att-other-type", entityId: "middle-progress" },
        { id: "att-survivor", entityId: "latest-completed" },
      ]);

      await client.query("BEGIN");
      migrationTransactionOpen = true;
      await client.query(migrationSql);
      await client.query("COMMIT");
      migrationTransactionOpen = false;

      await expect(
        client.query(
          `
            INSERT INTO "customer_responsibility_actions" (
              "id", "vendorId", "certificationId", "controlCode",
              "frameworkName", "controlTitle", "updatedAt"
            ) VALUES (
              'duplicate-null', 'vendor-1', NULL, 'A.5.1',
              'ISO 27001', 'Duplicate', NOW()
            )
          `,
        ),
      ).rejects.toThrow(/customer_responsibility_actions_null_cert_key/);
      await expect(
        client.query(
          `
            INSERT INTO "customer_responsibility_actions" (
              "id", "vendorId", "certificationId", "controlCode",
              "frameworkName", "controlTitle", "updatedAt"
            ) VALUES (
              'another-cert', 'vendor-1', 'cert-2', 'A.5.1',
              'ISO 27001', 'Another cert', NOW()
            )
          `,
        ),
      ).resolves.toBeDefined();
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
