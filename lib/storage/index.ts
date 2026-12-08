import {
  mkdir,
  readdir,
  readFile,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { dirname, relative, resolve, sep } from "node:path";
import { createHash } from "node:crypto";

import { env } from "@/lib/env";

export type StoredFile = { key: string; modifiedAt: Date };

export interface FileStorage {
  save(key: string, data: Buffer): Promise<void>;
  read(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  list(prefix?: string): Promise<StoredFile[]>;
}

// --------------- local-disk implementation ---------------

const storageRoot = resolve(env.EVIDENCE_STORAGE_PATH);

function resolveKeyPath(key: string): string {
  const fullPath = resolve(storageRoot, key);
  if (
    fullPath !== storageRoot &&
    !fullPath.startsWith(`${storageRoot}${sep}`)
  ) {
    throw new Error("Invalid storage key");
  }
  return fullPath;
}

const localDiskStorage: FileStorage = {
  async save(key, data) {
    const path = resolveKeyPath(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data);
  },
  async read(key) {
    return readFile(resolveKeyPath(key));
  },
  async delete(key) {
    await unlink(resolveKeyPath(key));
  },
  async list(prefix) {
    const files: StoredFile[] = [];

    async function walk(directory: string): Promise<void> {
      let entries;
      try {
        entries = await readdir(directory, { withFileTypes: true });
      } catch (error: unknown) {
        console.error(
          "Failed to read directory in storage sweep:",
          directory,
          error instanceof Error ? error.message : String(error),
        );
        return;
      }
      for (const entry of entries) {
        const entryPath = resolve(directory, entry.name);
        if (entry.isDirectory()) {
          await walk(entryPath);
        } else if (entry.isFile()) {
          const key = relative(storageRoot, entryPath).split(sep).join("/");
          if (prefix && !key.startsWith(prefix)) {
            continue;
          }
          const stats = await stat(entryPath);
          files.push({
            key,
            modifiedAt: stats.mtime,
          });
        }
      }
    }

    await walk(storageRoot);
    return files;
  },
};

// --------------- factory ---------------

type StorageSettings = Awaited<
  ReturnType<typeof import("@/lib/settings/index").getStorageSettings>
>;

async function resolveStorage(settings: StorageSettings): Promise<FileStorage> {
  if (settings.provider === "s3") {
    try {
      const { createS3Storage } = await import("./s3");
      return await createS3Storage({
        bucket: settings.s3Bucket,
        region: settings.s3Region,
        accessKeyId: settings.s3AccessKeyId,
        secretAccessKey: settings.s3SecretAccessKey,
      });
    } catch (error: unknown) {
      console.error(
        "Failed to initialise S3 storage client:",
        error instanceof Error ? error.message : String(error),
      );
    }
    console.warn(
      "S3 storage configured but failed to initialise — falling back to local storage.",
    );
  }

  if (settings.provider === "azure") {
    try {
      const { createAzureBlobStorage } = await import("./azure");
      return await createAzureBlobStorage({
        connectionString: settings.azureConnectionString,
        containerName: settings.azureContainerName,
      });
    } catch (error: unknown) {
      console.error(
        "Failed to initialise Azure Blob storage client:",
        error instanceof Error ? error.message : String(error),
      );
    }
    console.warn(
      "Azure Blob storage configured but failed to initialise — falling back to local storage.",
    );
  }

  return localDiskStorage;
}

function settingsFingerprint(settings: StorageSettings): string {
  const raw = `${settings.provider}|${settings.s3Bucket}|${settings.s3Region}|${settings.azureContainerName}|${settings.azureConnectionString}`;
  return createHash("sha256").update(raw).digest("hex").slice(0, 8);
}

let _storage: FileStorage | null = null;
let _fingerprint: string | null = null;
let _initPromise: Promise<FileStorage> | null = null;

export async function getStorage(): Promise<FileStorage> {
  const { getStorageSettings } = await import("@/lib/settings/index");
  const settings = await getStorageSettings();
  const fp = settingsFingerprint(settings);

  if (_storage && _fingerprint === fp) return _storage;

  if (!_initPromise) {
    _initPromise = resolveStorage(settings).then((storageSettings) => {
      _storage = storageSettings;
      _fingerprint = fp;
      _initPromise = null;
      return storageSettings;
    });
  }

  return _initPromise;
}

export const storage: FileStorage = {
  async save(key, data) {
    const storageInstance = await getStorage();
    return storageInstance.save(key, data);
  },
  async read(key) {
    const storageInstance = await getStorage();
    return storageInstance.read(key);
  },
  async delete(key) {
    const storageInstance = await getStorage();
    return storageInstance.delete(key);
  },
  async list(prefix) {
    const storageInstance = await getStorage();
    return storageInstance.list(prefix);
  },
};
