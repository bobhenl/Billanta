import { describe, expect, it } from "vitest";
import { readTableFile } from "../common/table-file";
import { unzip } from "../common/xlsx-read";
import { xlsxWorkbook } from "./xlsx-write";

describe("xlsxWorkbook", () => {
  it("reads back as the same table, text kept as text", () => {
    const rows = [
      ["Datum", "Bedrag excl", "Omschrijving"],
      ["5-3-2026", 100.5, '=HYPERLINK("x") & <b>'],
      ["6-3-2026", -21, ""],
    ];
    expect(readTableFile(xlsxWorkbook("Mutaties", rows))).toEqual([
      ["Datum", "Bedrag excl", "Omschrijving"],
      ["5-3-2026", "100.5", '=HYPERLINK("x") & <b>'],
      ["6-3-2026", "-21"],
    ]);
  });

  it("is a complete package Excel opens: content types and the root relationship", () => {
    const files = unzip(xlsxWorkbook("Mutaties", [["a"]]), () => true);
    expect([...files.keys()].sort()).toEqual([
      "[Content_Types].xml",
      "_rels/.rels",
      "xl/_rels/workbook.xml.rels",
      "xl/workbook.xml",
      "xl/worksheets/sheet1.xml",
    ]);
    expect(files.get("_rels/.rels")!.toString()).toContain('Target="xl/workbook.xml"');
  });

  it("stores numbers as numbers and escapes text", () => {
    const sheet = unzip(xlsxWorkbook("S", [[100.5, "a & <b>"]]), (n) => n.endsWith("sheet1.xml")).get("xl/worksheets/sheet1.xml")!.toString();
    expect(sheet).toContain('<c r="A1"><v>100.5</v></c>');
    expect(sheet).toContain('<c r="B1" t="inlineStr"><is><t xml:space="preserve">a &amp; &lt;b&gt;</t></is></c>');
  });

  it("names columns past Z", () => {
    const row = Array.from({ length: 28 }, (_, i) => i);
    expect(unzip(xlsxWorkbook("S", [row]), (n) => n.endsWith("sheet1.xml")).get("xl/worksheets/sheet1.xml")!.toString()).toContain('r="AB1"');
  });
});
