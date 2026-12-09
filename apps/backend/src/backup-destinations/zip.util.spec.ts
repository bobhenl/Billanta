import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { unzip } from "../common/xlsx-read";
import { buildZip } from "./zip.util";

describe("buildZip", () => {
  it("writes an archive that reads back byte for byte, Czech names included", () => {
    const text = Buffer.from("faktura;částka\r\n".repeat(200));
    const noise = randomBytes(5000);
    const zip = buildZip([
      { name: "csv/faktury.csv", data: text },
      { name: "pdf/faktura-ř.pdf", data: noise },
      { name: "empty.txt", data: Buffer.alloc(0) },
    ]);
    const files = unzip(zip, () => true);
    expect(files.get("csv/faktury.csv")!.equals(text)).toBe(true);
    expect(files.get("pdf/faktura-ř.pdf")!.equals(noise)).toBe(true);
    expect(files.get("empty.txt")!.length).toBe(0);
  });

  it("compresses text but stores incompressible data as is", () => {
    const text = Buffer.from("a".repeat(100_000));
    const noise = randomBytes(100_000);
    expect(buildZip([{ name: "a.txt", data: text }]).length).toBeLessThan(2_000);
    const stored = buildZip([{ name: "b.bin", data: noise }]);
    expect(stored.length).toBeLessThan(noise.length + 200);
    // Method 0 (stored) in the local header.
    expect(stored.readUInt16LE(8)).toBe(0);
  });

  it("flags names as UTF-8", () => {
    const zip = buildZip([{ name: "ž.txt", data: Buffer.from("x") }]);
    expect(zip.readUInt16LE(6) & 0x0800).toBe(0x0800);
  });

  it("refuses names that could escape the folder or collide", () => {
    expect(() => buildZip([{ name: "../x", data: Buffer.from("") }])).toThrow("backup_zip_bad_name");
    expect(() => buildZip([{ name: "a/../../x", data: Buffer.from("") }])).toThrow("backup_zip_bad_name");
    // A leading slash is dropped, never written as an absolute path.
    expect(unzip(buildZip([{ name: "/etc/x", data: Buffer.from("1") }]), () => true).has("etc/x")).toBe(true);
    expect(() => buildZip([{ name: "", data: Buffer.from("") }])).toThrow("backup_zip_bad_name");
    expect(() =>
      buildZip([
        { name: "a.txt", data: Buffer.from("1") },
        { name: "a.txt", data: Buffer.from("2") },
      ]),
    ).toThrow("backup_zip_bad_name");
  });
});
