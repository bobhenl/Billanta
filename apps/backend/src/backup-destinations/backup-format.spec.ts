import { describe, expect, it } from "vitest";
import { allowedFormats, backupFilename, effectiveFormat, isOwnBackupFile, selectForPruning } from "./backup-format";

const at = new Date("2026-12-09T10:20:30.456Z");

describe("backup formats", () => {
  it("never offers a webhook the SQLite file", () => {
    expect(allowedFormats("webhook")).toEqual(["json", "zip"]);
    expect(allowedFormats("s3")).toEqual(["json", "sqlite", "zip"]);
  });

  it("keeps the historical default of existing destination types", () => {
    expect(effectiveFormat("google_drive", null)).toBe("json");
    expect(effectiveFormat("webhook", null)).toBe("json");
    expect(effectiveFormat("sftp", null)).toBe("sqlite");
    expect(effectiveFormat("local", null)).toBe("sqlite");
    expect(effectiveFormat("dropbox", null)).toBe("zip");
    expect(effectiveFormat("github", undefined)).toBe("zip");
  });

  it("uses the stored choice, but not one the type cannot take", () => {
    expect(effectiveFormat("sftp", "zip")).toBe("zip");
    expect(effectiveFormat("webhook", "sqlite")).toBe("json");
    expect(effectiveFormat("s3", "bogus")).toBe("zip");
  });

  it("names files by time, format and encryption", () => {
    expect(backupFilename(at, "zip", false)).toBe("billanta-zaloha-2026-12-09T10-20-30-456Z.zip");
    expect(backupFilename(at, "sqlite", true)).toBe("billanta-zaloha-2026-12-09T10-20-30-456Z.db.age");
    expect(backupFilename(at, "json", false)).toBe("billanta-zaloha-2026-12-09T10-20-30-456Z.json");
  });

  it("recognises only its own file names", () => {
    expect(isOwnBackupFile(backupFilename(at, "zip", true))).toBe(true);
    expect(isOwnBackupFile("billanta-zaloha-2026-12-09T10-20-30-456Z (1).zip")).toBe(false);
    expect(isOwnBackupFile("tax-return-2026.zip")).toBe(false);
    expect(isOwnBackupFile("xbillanta-zaloha-2026-12-09T10-20-30-456Z.zip")).toBe(false);
    expect(isOwnBackupFile("billanta-zaloha-2026-12-09T10-20-30-456Z.zip.bak")).toBe(false);
  });
});

describe("selectForPruning", () => {
  const file = (iso: string, ext = "zip") => ({ name: backupFilename(new Date(iso), "zip", false).replace(/zip$/, ext) });
  const jan = file("2026-01-01T00:00:00.000Z");
  const feb = file("2026-02-01T00:00:00.000Z", "db");
  const mar = file("2026-03-01T00:00:00.000Z");
  const apr = file("2026-04-01T00:00:00.000Z", "json");
  const foreign = { name: "my-notes.txt" };

  it("deletes everything but the newest N, whatever order the storage lists them in", () => {
    expect(selectForPruning([mar, foreign, jan, apr, feb], 2)).toEqual([feb, jan]);
  });

  it("never touches files it did not write", () => {
    expect(selectForPruning([foreign, jan], 1)).toEqual([]);
    expect(selectForPruning([foreign, jan, feb], 1)).toEqual([jan]);
  });

  it("keeps everything without a limit", () => {
    expect(selectForPruning([jan, feb, mar], null)).toEqual([]);
    expect(selectForPruning([jan, feb, mar], 0)).toEqual([]);
    expect(selectForPruning([jan, feb], 5)).toEqual([]);
    expect(selectForPruning([jan, feb], -1)).toEqual([]);
  });
});
