import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, isAbsolute, resolve, sep } from "node:path";
import { AppError } from "./AppError.js";

const maximumBytes = 10 * 1024 * 1024;
const allowedTypes = new Map([
  ["application/pdf", { extension: ".pdf", signature: (data: Buffer) => data.subarray(0, 5).toString() === "%PDF-" }],
  ["image/jpeg", { extension: ".jpg", signature: (data: Buffer) => data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff }],
  ["image/png", { extension: ".png", signature: (data: Buffer) => data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) }],
]);

const storageDirectory = (): string =>
  resolve(
    process.env.TASK_EVIDENCE_STORAGE_DIR ??
      resolve(process.cwd(), "private-storage", "task-evidence"),
  );

const safeName = (name: string): string => {
  const cleaned = basename(name)
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[^\w.-]/g, "_")
    .slice(0, 255);
  return cleaned || "evidence";
};

const resolveStoragePath = (storageKey: string): string => {
  if (!/^[0-9a-f-]{36}\.(pdf|jpg|png)$/i.test(storageKey)) {
    throw new Error("Invalid task evidence storage key");
  }
  const root = storageDirectory();
  const target = resolve(root, storageKey);
  if (!target.startsWith(`${root}${sep}`) || isAbsolute(storageKey)) {
    throw new Error("Invalid task evidence storage path");
  }
  return target;
};

export const storeTaskEvidence = async (
  data: Buffer,
  originalName: string,
  mediaType: string,
) => {
  if (data.length === 0 || data.length > maximumBytes) {
    throw new AppError("Evidence file must be between 1 byte and 10 MB", 400);
  }
  const type = allowedTypes.get(mediaType.toLowerCase());
  if (!type || !type.signature(data)) {
    throw new AppError("Evidence must be a valid PDF, JPEG, or PNG file", 400);
  }

  const storageKey = `${randomUUID()}${type.extension}`;
  const path = resolveStoragePath(storageKey);
  await mkdir(storageDirectory(), { recursive: true, mode: 0o700 });
  await writeFile(path, data, { flag: "wx", mode: 0o600 });

  return {
    storageKey,
    originalName: safeName(originalName),
    mediaType: mediaType.toLowerCase(),
    byteSize: data.length,
    sha256: createHash("sha256").update(data).digest("hex"),
    path,
  };
};

export const readTaskEvidence = async (storageKey: string): Promise<Buffer> =>
  readFile(resolveStoragePath(storageKey));

export const removeTaskEvidence = async (storageKey: string): Promise<void> => {
  await rm(resolveStoragePath(storageKey), { force: true });
};
