import { z } from "zod";

import { getBuildInfo } from "@/lib/build-info";
import { getUpdateSettings, updateUpdateSettings } from "@/lib/settings";
import type { UpdateSettings } from "@/lib/settings/schema";

const RELEASES_API =
  "https://api.github.com/repos/mitchelljfranklin/mitch-risk/releases/latest";
const RELEASES_FALLBACK =
  "https://github.com/mitchelljfranklin/mitch-risk/releases";
const REQUEST_TIMEOUT_MS = 5_000;

export const UPDATE_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

const releaseSchema = z.object({
  tag_name: z.string().min(1),
  html_url: z.string().optional(),
  prerelease: z.boolean().optional(),
});

export type ParsedVersion = {
  major: number;
  minor: number;
  patch: number;
  prerelease: boolean;
};

export type UpdateState = UpdateSettings & {
  currentVersion: string;
  updateAvailable: boolean;
};

export function parseVersion(value: string): ParsedVersion | null {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/.exec(
    value.trim().replace(/^v/i, ""),
  );
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: Boolean(match[4]),
  };
}

export function compareVersions(left: string, right: string): number {
  const leftVersion = parseVersion(left);
  const rightVersion = parseVersion(right);
  if (!leftVersion || !rightVersion) return 0;

  for (const key of ["major", "minor", "patch"] as const) {
    if (leftVersion[key] !== rightVersion[key]) {
      return leftVersion[key] > rightVersion[key] ? 1 : -1;
    }
  }

  if (leftVersion.prerelease !== rightVersion.prerelease) {
    return leftVersion.prerelease ? -1 : 1;
  }
  return 0;
}

export function isUpdateAvailable(
  currentVersion: string,
  latestVersion: string,
): boolean {
  if (!latestVersion.trim()) return false;
  return compareVersions(latestVersion, currentVersion) > 0;
}

export async function fetchLatestRelease(): Promise<{
  version: string;
  releaseUrl: string;
}> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(RELEASES_API, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "mitch-risk-update-check",
      },
      redirect: "error",
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) {
      throw new Error(`GitHub release request failed (${response.status})`);
    }

    const parsed = releaseSchema.safeParse(await response.json());
    if (!parsed.success || parsed.data.prerelease) {
      throw new Error("GitHub release response was not a stable release");
    }

    const version = parseVersion(parsed.data.tag_name);
    if (!version) {
      throw new Error("GitHub release tag was not a valid version");
    }
    if (version.prerelease) {
      throw new Error("GitHub release response was not a stable release");
    }

    const releaseUrl = parsed.data.html_url?.startsWith("https://github.com/")
      ? parsed.data.html_url
      : RELEASES_FALLBACK;

    return {
      version: `${version.major}.${version.minor}.${version.patch}`,
      releaseUrl,
    };
  } finally {
    clearTimeout(timeout);
  }
}

function stateFrom(
  settings: UpdateSettings,
  currentVersion: string,
): UpdateState {
  return {
    ...settings,
    currentVersion,
    updateAvailable: isUpdateAvailable(currentVersion, settings.latestVersion),
  };
}

export async function getUpdateState(): Promise<UpdateState> {
  const settings = await getUpdateSettings();
  return stateFrom(settings, getBuildInfo().version);
}

export async function runUpdateCheck(options?: {
  force?: boolean;
  shouldContinue?: () => boolean;
}): Promise<UpdateState> {
  const settings = await getUpdateSettings();
  const currentVersion = getBuildInfo().version;

  if (!settings.enabled && !options?.force) {
    return stateFrom(settings, currentVersion);
  }

  let latestVersion = settings.latestVersion;
  let releaseUrl = settings.releaseUrl;
  let lastError = "";

  try {
    const latest = await fetchLatestRelease();
    latestVersion = latest.version;
    releaseUrl = latest.releaseUrl;
  } catch (error: unknown) {
    lastError = "Unable to check for updates.";
    console.warn(
      "[updates] check failed:",
      error instanceof Error ? error.message : String(error),
    );
  }

  if (options?.shouldContinue && !options.shouldContinue()) {
    return stateFrom(settings, currentVersion);
  }

  const checkResult = {
    latestVersion,
    releaseUrl,
    checkedAt: new Date().toISOString(),
    lastError,
  };
  await updateUpdateSettings(checkResult);
  const nextSettings: UpdateSettings = {
    ...settings,
    ...checkResult,
  };
  return stateFrom(nextSettings, currentVersion);
}
