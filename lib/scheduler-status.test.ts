import { describe, expect, it, vi } from "vitest";

import en from "../messages/en.json";
import es from "../messages/es.json";
import {
  describeSchedulerLastRun,
  formatSchedulerLastRun,
  isSchedulerHealthy,
  localizeSchedulerFailureMessage,
  localizeSchedulerJobName,
  parseSchedulerFailureSummary,
  schedulerFailuresForRun,
} from "./scheduler-status";

function healthTranslator(catalog: unknown) {
  const health = (catalog as { Admin: { health: Record<string, unknown> } })
    .Admin.health;
  return (key: string, values: Record<string, string | number> = {}) => {
    const template = key
      .split(".")
      .reduce<unknown>(
        (node, part) =>
          node && typeof node === "object"
            ? (node as Record<string, unknown>)[part]
            : undefined,
        health,
      );
    if (typeof template !== "string") {
      throw new Error(`Missing translation key ${key}`);
    }
    return template.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
      name in values ? String(values[name]) : placeholder,
    );
  };
}

const NOW = new Date("2026-12-18T12:00:00.000Z").getTime();

describe("describeSchedulerLastRun", () => {
  it("reports never for missing or invalid timestamps", () => {
    expect(describeSchedulerLastRun(null, NOW)).toEqual({ key: "never" });
    expect(describeSchedulerLastRun("not-a-date", NOW)).toEqual({
      key: "never",
    });
  });

  it("reports recent runs with the appropriate bucket", () => {
    expect(describeSchedulerLastRun("2026-12-18T12:01:00.000Z", NOW)).toEqual({
      key: "justNow",
    });
    expect(describeSchedulerLastRun("2026-12-18T11:59:30.000Z", NOW)).toEqual({
      key: "lessThanMinute",
    });
    expect(describeSchedulerLastRun("2026-12-18T11:59:00.000Z", NOW)).toEqual({
      key: "minuteAgo",
    });
    expect(describeSchedulerLastRun("2026-12-18T11:57:00.000Z", NOW)).toEqual({
      key: "minutesAgo",
      count: 3,
    });
    expect(describeSchedulerLastRun("2026-12-18T11:00:00.000Z", NOW)).toEqual({
      key: "hourAgo",
    });
    expect(describeSchedulerLastRun("2026-12-18T09:00:00.000Z", NOW)).toEqual({
      key: "hoursAgo",
      count: 3,
    });
    expect(describeSchedulerLastRun("2026-12-17T12:00:00.000Z", NOW)).toEqual({
      key: "dayAgo",
    });
    expect(describeSchedulerLastRun("2026-12-15T12:00:00.000Z", NOW)).toEqual({
      key: "daysAgo",
      count: 3,
    });
  });
});

describe("formatSchedulerLastRun", () => {
  it("passes the count only for counted buckets", () => {
    const translate = vi.fn((key: string, values?: { count: number }) =>
      values ? `${key}:${values.count}` : key,
    );

    expect(
      formatSchedulerLastRun(
        "2026-12-18T11:57:00.000Z",
        translate as never,
        NOW,
      ),
    ).toBe("minutesAgo:3");
    expect(
      formatSchedulerLastRun(
        "2026-12-18T11:59:00.000Z",
        translate as never,
        NOW,
      ),
    ).toBe("minuteAgo");
  });
});

describe("isSchedulerHealthy", () => {
  it("requires the internal scheduler and a recent last run", () => {
    expect(isSchedulerHealthy(true, "2026-12-18T11:56:00.000Z", NOW)).toBe(
      true,
    );
    expect(isSchedulerHealthy(false, "2026-12-18T11:56:00.000Z", NOW)).toBe(
      false,
    );
    expect(isSchedulerHealthy(true, null, NOW)).toBe(false);
    expect(isSchedulerHealthy(true, "2026-12-18T11:30:00.000Z", NOW)).toBe(
      false,
    );
    expect(isSchedulerHealthy(true, "bad", NOW)).toBe(false);
    expect(isSchedulerHealthy(true, "2026-12-18T11:45:00.000Z", NOW)).toBe(
      true,
    );
    expect(isSchedulerHealthy(true, "2026-12-18T11:44:59.999Z", NOW)).toBe(
      false,
    );
    expect(isSchedulerHealthy(true, "2026-12-18T12:01:00.000Z", NOW)).toBe(
      true,
    );
  });

  it("marks the scheduler unhealthy when the latest run reported job failures", () => {
    expect(
      isSchedulerHealthy(true, "2026-12-18T11:56:00.000Z", NOW, [
        { job: "update check", message: "failed" },
      ]),
    ).toBe(false);
  });
});

describe("scheduler failure summaries", () => {
  it("parses valid summaries and rejects malformed values", () => {
    expect(
      parseSchedulerFailureSummary({
        runAt: "2026-12-18T11:56:00.000Z",
        failures: [{ job: "update check", message: "failed" }],
      }),
    ).toEqual({
      runAt: "2026-12-18T11:56:00.000Z",
      failures: [{ job: "update check", message: "failed" }],
    });
    expect(parseSchedulerFailureSummary(null)).toBeNull();
    expect(parseSchedulerFailureSummary({ runAt: 1, failures: [] })).toBeNull();
    expect(
      parseSchedulerFailureSummary({ runAt: "2026-12-18", failures: [{}] }),
    ).toBeNull();
  });

  it("only returns failures matching the latest run timestamp", () => {
    const summary = {
      runAt: "2026-12-18T11:56:00.000Z",
      failures: [{ job: "update check", message: "failed" }],
    };
    expect(
      schedulerFailuresForRun(summary, "2026-12-18T11:56:00.000Z"),
    ).toEqual(summary.failures);
    expect(
      schedulerFailuresForRun(summary, "2026-12-18T11:57:00.000Z"),
    ).toEqual([]);
    expect(schedulerFailuresForRun(summary, null)).toEqual([]);
  });
});

describe("scheduler failure localization", () => {
  it("translates known job names and falls back to the raw name", () => {
    const enTranslator = healthTranslator(en);
    expect(
      localizeSchedulerJobName("assessment overdue webhooks", enTranslator),
    ).toBe("Assessment overdue webhooks");
    expect(localizeSchedulerJobName("custom job", enTranslator)).toBe(
      "custom job",
    );

    const esTranslator = healthTranslator(es);
    expect(localizeSchedulerJobName("update check", esTranslator)).toBe(
      "Comprobación de actualizaciones",
    );
  });

  it("translates known failure templates and technical details", () => {
    const enTranslator = healthTranslator(en);
    expect(
      localizeSchedulerFailureMessage(
        "2 overdue webhook dispatch(es) failed: 2 webhook deliveries failed: webhook transport failed (network)",
        enTranslator,
      ),
    ).toBe(
      "2 overdue webhook dispatch(es) failed: 2 webhook deliveries failed: webhook transport failed (network)",
    );
    expect(
      localizeSchedulerFailureMessage(
        "3 reminder email(s) failed to send",
        enTranslator,
      ),
    ).toBe("3 reminder email(s) failed to send");
    expect(
      localizeSchedulerFailureMessage(
        "1 recurring assessment failure(s): creation failed for a1: db down",
        enTranslator,
      ),
    ).toBe(
      "1 recurring assessment failure(s): creation failed for a1: db down",
    );
    expect(
      localizeSchedulerFailureMessage(
        "1 orphaned file(s) could not be deleted: permission denied",
        enTranslator,
      ),
    ).toBe("1 orphaned file(s) could not be deleted: permission denied");
    expect(
      localizeSchedulerFailureMessage(
        "2 certification webhook dispatch(es) failed: webhook delivery returned HTTP 503",
        enTranslator,
      ),
    ).toBe(
      "2 certification webhook dispatch(es) failed: webhook delivery returned HTTP 503",
    );
    expect(
      localizeSchedulerFailureMessage(
        "1 escalation email(s) failed to send",
        enTranslator,
      ),
    ).toBe("1 escalation email(s) failed to send");
    expect(
      localizeSchedulerFailureMessage(
        "1 expiry notice email(s) failed to send",
        enTranslator,
      ),
    ).toBe("1 expiry notice email(s) failed to send");
    expect(
      localizeSchedulerFailureMessage(
        "1 board pack email(s) failed to send",
        enTranslator,
      ),
    ).toBe("1 board pack email(s) failed to send");
    expect(
      localizeSchedulerFailureMessage(
        "1 overdue webhook dispatch(es) failed: 1 webhook deliveries failed: webhook target rejected (publicOnly)",
        enTranslator,
      ),
    ).toBe(
      "1 overdue webhook dispatch(es) failed: 1 webhook deliveries failed: webhook target rejected (publicOnly)",
    );
    expect(
      localizeSchedulerFailureMessage(
        "1 overdue webhook dispatch(es) failed: 1 webhook deliveries failed: webhook signing secret could not be decrypted",
        enTranslator,
      ),
    ).toBe(
      "1 overdue webhook dispatch(es) failed: 1 webhook deliveries failed: webhook signing secret could not be decrypted",
    );
    expect(
      localizeSchedulerFailureMessage(
        "1 recurring assessment failure(s): invite email failed for assessment a1",
        enTranslator,
      ),
    ).toBe(
      "1 recurring assessment failure(s): invite email failed for assessment a1",
    );
    expect(
      localizeSchedulerFailureMessage(
        "1 certification webhook dispatch(es) failed: webhook transport failed (network); 2 expiry notice email(s) failed to send",
        enTranslator,
      ),
    ).toBe(
      "1 certification webhook dispatch(es) failed: webhook transport failed (network); 2 expiry notice email(s) failed to send",
    );
    expect(
      localizeSchedulerFailureMessage(
        "Unable to check for updates.",
        enTranslator,
      ),
    ).toBe("Unable to check");
    expect(
      localizeSchedulerFailureMessage("raw db explosion", enTranslator),
    ).toBe("Unexpected error: raw db explosion");
  });

  it("renders localized failure text", () => {
    const esTranslator = healthTranslator(es);
    expect(
      localizeSchedulerFailureMessage(
        "Unable to check for updates.",
        esTranslator,
      ),
    ).toBe("No se pudo comprobar");
    expect(
      localizeSchedulerFailureMessage(
        "1 reminder email(s) failed to send",
        esTranslator,
      ),
    ).toBe("1 correo(s) de recordatorio no se pudieron enviar");
    expect(
      localizeSchedulerFailureMessage(
        "1 certification webhook dispatch(es) failed: webhook transport failed (network); 2 expiry notice email(s) failed to send",
        esTranslator,
      ),
    ).toBe(
      "1 envío(s) de webhook de certificación fallaron: falló el transporte del webhook (network); 2 aviso(s) de vencimiento no se pudieron enviar",
    );
  });
});
