import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { generateCiiXml, XRECHNUNG_SMALL_BUSINESS_REASON, type IsdocInvoiceInput, type XRechnungOptions } from "@faktur/cz-compliance";
import { describe, expect, it } from "vitest";
import { validateXML } from "xmllint-wasm";
import type * as schema from "../../drizzle/schema";
import { assertHybridPdfCountry, assertXRechnungCountry, ciiProfileOf, hybridCiiOptions, leitwegIdFor, xrechnungInput } from "./xrechnung-input";

type TenantRow = typeof schema.tenants.$inferSelect;

// The UN/CEFACT CII D16B schema, vendored with its checksums (packages/cz-compliance/schemas/cii-d16b/README.md).
const SCHEMA_DIR = join(__dirname, "../../../../packages/cz-compliance/schemas/cii-d16b");
const SCHEMA_FILES = {
  "CrossIndustryInvoice_100pD16B.xsd": "b9798aafcba039d0630f0015ffae5092a1758bf924d19d97b6bf0bf9d95f22a0",
  "CrossIndustryInvoice_QualifiedDataType_100pD16B.xsd": "a39e0662c31fbdca22237118d6b6bbfa16f69efbd1ee5b23787366349c5b924d",
  "CrossIndustryInvoice_ReusableAggregateBusinessInformationEntity_100pD16B.xsd": "cc682d67791ffe16c45320619ff089a1c8f3ad22691fc426e4056f2e67909fe0",
  "CrossIndustryInvoice_UnqualifiedDataType_100pD16B.xsd": "5d4ce8a6445caa4b7691f6fba6ad08e312e6a853cd3a422666d121ee2d13ef8c",
} as const;

const raw = (name: keyof typeof SCHEMA_FILES) => readFileSync(join(SCHEMA_DIR, name));
const file = (name: keyof typeof SCHEMA_FILES) => ({ fileName: name, contents: raw(name).toString("utf8") });

async function xsdErrors(xml: string): Promise<string[]> {
  const result = await validateXML({
    xml: [{ fileName: "invoice.xml", contents: xml }],
    schema: [file("CrossIndustryInvoice_100pD16B.xsd")],
    preload: [
      file("CrossIndustryInvoice_QualifiedDataType_100pD16B.xsd"),
      file("CrossIndustryInvoice_ReusableAggregateBusinessInformationEntity_100pD16B.xsd"),
      file("CrossIndustryInvoice_UnqualifiedDataType_100pD16B.xsd"),
    ],
  });
  return result.valid ? [] : result.errors.map((e) => e.message);
}

const tenant = (country: string, overrides: Partial<TenantRow> = {}) =>
  ({ country, addressCountry: country, email: "rechnung@muster.example", phone: "+49 341 0000000", taxIds: { tax: "231/123/45678" }, ...overrides }) as TenantRow;

// Fictitious parties.
function input(overrides: Partial<IsdocInvoiceInput> = {}): IsdocInvoiceInput {
  return {
    invoiceNumber: "RE-2027-0042",
    issueDate: "2027-03-10",
    dueDate: "2027-03-24",
    taxableSupplyDate: "2027-03-05",
    currency: "EUR",
    supplier: {
      legalName: "Muster Webdesign GmbH",
      ico: "HRB 99999",
      dic: "DE999999999",
      isVatPayer: true,
      address: { street: "Beispielweg", houseNumber: "7", city: "Leipzig", postalCode: "04109", countryCode: "DE" },
    },
    customer: {
      legalName: "Stadt Musterhausen",
      address: { street: "Rathausplatz 1", city: "Musterhausen", postalCode: "12345", countryCode: "DE" },
    },
    lineItems: [{ description: "Wartung", quantity: 2, unit: "hod", unitPriceWithoutVat: 80, vatRate: "base", vatRatePercent: 19 }],
    totals: { totalWithoutVat: 160, totalVat: 30.4, totalWithVat: 190.4, vatRecapitulation: [] },
    bankAccount: { iban: "DE02120300000000202051" },
    ...overrides,
  };
}

describe("CII D16B schema", () => {
  it.each(Object.entries(SCHEMA_FILES))("%s matches the checksum in its README", (name, sha) => {
    expect(createHash("sha256").update(raw(name as keyof typeof SCHEMA_FILES)).digest("hex")).toBe(sha);
  });

  it("accepts the hybrid PDF's XML in both profiles, with a Leitweg-ID and as a credit note", async () => {
    const x = xrechnungInput(tenant("DE"), input(), {}, "991-33333TEST-33");
    expect(await xsdErrors(generateCiiXml(x.input, { ...x.options, profile: "xrechnung" }))).toEqual([]);
    expect(await xsdErrors(generateCiiXml(x.input, { ...x.options, profile: "en16931" }))).toEqual([]);
    const note: XRechnungOptions = { ...x.options, documentType: "credit_note", precedingInvoice: { number: "RE-2027-0041" } };
    expect(await xsdErrors(generateCiiXml(x.input, note))).toEqual([]);
  });

  it("rejects a document that breaks it", async () => {
    const xml = generateCiiXml(input()).replace("<ram:TypeCode>380</ram:TypeCode>", "<ram:Kind>380</ram:Kind>");
    expect((await xsdErrors(xml)).length).toBeGreaterThan(0);
  });
});

describe("country gates", () => {
  it("offers XRechnung and ZUGFeRD to a German company, Factur-X to a French one", () => {
    expect(() => assertXRechnungCountry(tenant("DE"))).not.toThrow();
    expect(assertHybridPdfCountry(tenant("DE"))).toBe("zugferd");
    expect(assertHybridPdfCountry(tenant("FR"))).toBe("facturx");
  });

  it("refuses countries whose pack has neither format", () => {
    expect(() => assertXRechnungCountry(tenant("CZ"))).toThrow("xrechnung_de_only");
    expect(() => assertXRechnungCountry(tenant("FR"))).toThrow("xrechnung_de_only");
    expect(() => assertHybridPdfCountry(tenant("CZ"))).toThrow("hybrid_pdf_unsupported");
    expect(() => assertHybridPdfCountry(tenant("PL"))).toThrow("hybrid_pdf_unsupported");
  });
});

describe("leitwegIdFor", () => {
  it("prefers the request, then the contact, and ignores blanks", () => {
    const contact = { taxIds: { leitweg: "991-33333TEST-33" } };
    expect(leitwegIdFor(contact, " 04011000-1234512345-06 ")).toBe("04011000-1234512345-06");
    expect(leitwegIdFor(contact, "  ")).toBe("991-33333TEST-33");
    expect(leitwegIdFor(contact)).toBe("991-33333TEST-33");
    expect(leitwegIdFor({ taxIds: {} })).toBeNull();
    expect(leitwegIdFor(null)).toBeNull();
  });
});

describe("ciiProfileOf", () => {
  it("takes the profile asked for, else XRECHNUNG only for a public buyer", () => {
    expect(ciiProfileOf("en16931", "991-33333TEST-33")).toBe("en16931");
    expect(ciiProfileOf("xrechnung", null)).toBe("xrechnung");
    expect(ciiProfileOf(undefined, "991-33333TEST-33")).toBe("xrechnung");
    expect(ciiProfileOf(undefined, null)).toBe("en16931");
    expect(() => ciiProfileOf("basic", null)).toThrow("invalid_cii_profile");
  });
});

describe("hybridCiiOptions", () => {
  const fr = input({
    supplier: {
      legalName: "Atelier Fictif",
      ico: "12345678900011",
      address: { street: "Rue Imaginaire 4", city: "Lyon", postalCode: "69001", countryCode: "FR" },
    },
    customer: { legalName: "Client Inventé SARL", address: { street: "Quai 2", city: "Nantes", postalCode: "44000", countryCode: "FR" } },
  });

  it("keeps the German exemption texts for ZUGFeRD", () => {
    const options = hybridCiiOptions(input(), {}, "zugferd", "en16931", "en");
    expect(options).toEqual({ profile: "en16931" });
    expect(generateCiiXml(input({ supplier: { ...input().supplier, isVatPayer: false } }), options)).toContain(XRECHNUNG_SMALL_BUSINESS_REASON);
  });

  it("gives Factur-X the French pack's wording in the document language", () => {
    const options = hybridCiiOptions(fr, {}, "facturx", "en16931", "fr");
    expect(options.smallBusinessReason).toMatch(/293 B/);
    expect(options.reverseChargeReason).toBe("Autoliquidation");
    const abroad = hybridCiiOptions({ ...fr, customer: { ...fr.customer, address: { ...fr.customer.address, countryCode: "DE" } } }, {}, "facturx", "en16931", "fr");
    expect(abroad.reverseChargeReason).toBe("Autoliquidation / Reverse charge");
  });
});
