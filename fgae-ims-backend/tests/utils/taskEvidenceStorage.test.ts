import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  readTaskEvidence,
  removeTaskEvidence,
  storeTaskEvidence,
} from "../../src/utils/taskEvidenceStorage.js";

const originalDirectory = process.env.TASK_EVIDENCE_STORAGE_DIR;
let testDirectory: string;

afterEach(async () => {
  if (testDirectory) {
    await rm(testDirectory, { recursive: true, force: true });
  }
  if (originalDirectory === undefined) {
    delete process.env.TASK_EVIDENCE_STORAGE_DIR;
  } else {
    process.env.TASK_EVIDENCE_STORAGE_DIR = originalDirectory;
  }
});

describe("private task evidence storage", () => {
  it("stores supported evidence outside the database and reads it by opaque key", async () => {
    testDirectory = await mkdtemp(join(tmpdir(), "fgae-task-evidence-"));
    process.env.TASK_EVIDENCE_STORAGE_DIR = testDirectory;
    const bytes = Buffer.from("%PDF-1.7\nsample");

    const stored = await storeTaskEvidence(
      bytes,
      "../report.pdf",
      "application/pdf",
    );

    expect(stored.originalName).toBe("report.pdf");
    expect(stored.storageKey).toMatch(/^[0-9a-f-]{36}\.pdf$/i);
    expect(await readTaskEvidence(stored.storageKey)).toEqual(bytes);
    await removeTaskEvidence(stored.storageKey);
  });

  it("rejects content whose signature does not match an allowed media type", async () => {
    testDirectory = await mkdtemp(join(tmpdir(), "fgae-task-evidence-"));
    process.env.TASK_EVIDENCE_STORAGE_DIR = testDirectory;

    await expect(
      storeTaskEvidence(Buffer.from("not a PDF"), "evidence.pdf", "application/pdf"),
    ).rejects.toThrow(/valid PDF/i);
  });
});
