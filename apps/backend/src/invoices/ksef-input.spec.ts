import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BadRequestException } from "@nestjs/common";
import type { IsdocInvoiceInput, KsefFa3Options } from "@faktur/cz-compliance";
import { describe, expect, it } from "vitest";
import { validateXML } from "xmllint-wasm";
import { assertKsefDocument, generateKsefXml, ksefOptions } from "./ksef-input";

// The official FA(3) schema, vendored with its checksums (packages/cz-compliance/schemas/ksef-fa3/README.md).
const SCHEMA_DIR = join(__dirname, "../../../../packages/cz-compliance/schemas/ksef-fa3");
const SCHEMA_FILES = {
  "FA3_schemat.xsd": "b646b6b525f51adf1bb2545f111fc8ca6e7aa6dd2f98948f1667d3695c06d958",
  "StrukturyDanych_v10-0E.xsd": "1137ce6e3c11c2b9ef3f05e4e72d6dcd6b4fa94908ea558f2ba15de0259bb2aa",
  "ElementarneTypyDanych_v10-0E.xsd": "8a531cb181d3e298d11b28766655ae91fee2d7851440095932ffc82137ed2be1",
  "KodyKrajow_v10-0E.xsd": "1d41a1b3184188f2d20a51d3afde26204dda182ec5dacf018204dcc9870dc644",
} as const;
const CRD_BASE = "http://crd.gov.pl/xml/schematy/dziedzinowe/mf/2022/01/05/eD/DefinicjeTypy/";

const raw = (name: keyof typeof SCHEMA_FILES) => readFileSync(join(SCHEMA_DIR, name));
// libxml would fetch the imports from crd.gov.pl; point them at the local copies instead.
// Only schemaLocation changes: the same URL is also the etd namespace.
const local = (name: keyof typeof SCHEMA_FILES) => ({
  fileName: name,
  contents: raw(name).toString("utf8").split(`schemaLocation="${CRD_BASE}`).join('schemaLocation="'),
});

async function xsdErrors(xml: string): Promise<string[]> {
  const result = await validateXML({
    xml: [{ fileName: "invoice.xml", contents: xml }],
    schema: [local("FA3_schemat.xsd")],
    preload: [local("StrukturyDanych_v10-0E.xsd"), local("ElementarneTypyDanych_v10-0E.xsd"), local("KodyKrajow_v10-0E.xsd")],
  });
  return result.valid ? [] : result.errors.map((e) => e.message);
}

// Fictitious companies; the NIPs only have valid check digits.
const SELLER_NIP = "1112223332";

function input(overrides: Partial<IsdocInvoiceInput> = {}): IsdocInvoiceInput {
  return {
    invoiceNumber: "FV/2026/12/007",
    issueDate: "2026-12-04",
    dueDate: "2026-12-18",
    taxableSupplyDate: "2026-11-30",
    currency: "PLN",
    supplier: {
      legalName: "Przykładowa Pracownia Sp. z o.o.",
      dic: `PL${SELLER_NIP}`,
      ico: "123456785",
      address: { street: "ul. Zmyślona", houseNumber: "12", city: "Toruń", postalCode: "87-100", countryCode: "PL" },
      email: "faktury@pracownia.example",
      phone: "+48 600 000 000",
    },
    customer: {
      legalName: "Wymyślony Klient & Syn S.A.",
      dic: "3216549870",
      address: { street: "ul. Nieistniejąca", houseNumber: "3/5", city: "Kielce", postalCode: "25-001", countryCode: "PL" },
    },
    lineItems: [
      { description: "Projekt graficzny", quantity: 3, unit: "godz.", unitPriceWithoutVat: 150, vatRate: "base", vatRatePercent: 23 },
      { description: "Książka", quantity: 2, unit: "szt.", unitPriceWithoutVat: 40.5, vatRate: "reduced", vatRatePercent: 5 },
      { description: "Usługa gastronomiczna", quantity: 1.25, unitPriceWithoutVat: 99.9999, vatRate: "reduced2", vatRatePercent: 8 },
    ],
    totals: { totalWithoutVat: 0, totalVat: 0, totalWithVat: 0, vatRecapitulation: [] },
    bankAccount: { iban: "PL61 1090 1014 0000 0712 1981 2874", bic: "WBKPPLPP", bankName: "Bank Przykładowy" },
    orderNumber: "ZAM-42",
    ...overrides,
  };
}

const options = (extra: Partial<KsefFa3Options> = {}): KsefFa3Options => ({ createdAt: new Date("2026-12-04T10:15:30Z"), ...extra });
const czBuyer = {
  legalName: "Fiktivní Odběratel s.r.o.",
  dic: "CZ12345679",
  address: { street: "Smyšlená", houseNumber: "1", city: "Brno", postalCode: "602 00", countryCode: "CZ" },
};
const usBuyer = { legalName: "Fictional Inc", address: { street: "1 Main St", city: "Austin", postalCode: "73301", countryCode: "US" } };
const zeroLine = [{ description: "Krzesło", quantity: 4, unitPriceWithoutVat: 250, vatRate: "zero" as const, vatRatePercent: 0 }];
const creditLines = [{ description: "Projekt graficzny", quantity: -1, unitPriceWithoutVat: 150, vatRate: "base" as const, vatRatePercent: 23 }];

describe("vendored FA(3) schema", () => {
  it.each(Object.entries(SCHEMA_FILES))("%s matches the checksum in its README", (name, sha) => {
    expect(createHash("sha256").update(raw(name as keyof typeof SCHEMA_FILES)).digest("hex")).toBe(sha);
  });

  it("rejects a document that breaks it", async () => {
    const xml = generateKsefXml(input(), options()).replace("<P_15>", "<P_15>x");
    expect(await xsdErrors(xml)).not.toEqual([]);
  });
});

describe("generated FA(3) passes the official XSD", () => {
  const cases: Array<[string, IsdocInvoiceInput, KsefFa3Options]> = [
    ["domestic, three rates", input(), options()],
    ["foreign currency with PLN VAT", input({ currency: "EUR", exchangeRate: 4.2345 }), options()],
    ["EU buyer, 0 WDT", input({ customer: czBuyer, lineItems: zeroLine }), options()],
    ["non-EU buyer, 0 EX", input({ customer: { ...usBuyer, dic: "99-1234567" }, lineItems: zeroLine }), options()],
    ["domestic reverse charge", input(), options({ reverseCharge: true })],
    ["EU reverse charge, np II", input({ customer: czBuyer }), options({ reverseCharge: true })],
    ["non-EU reverse charge, np I", input({ customer: usBuyer }), options({ reverseCharge: true })],
    ["small-business exemption", input(), options({ smallBusinessExempt: true })],
    ["consumer without tax number", input({ customer: { legalName: "Jan Przykładowy", address: { street: "", city: "", postalCode: "", countryCode: "PL" } } }), options()],
    ["paid in cash", input({ bankAccount: undefined }), options({ paymentMethod: "cash", paidAt: "2026-12-05" })],
    ["other payment method", input(), options({ paymentMethod: "other", paymentMethodLabel: "Barter" })],
    [
      "correction without KSeF number",
      input({ invoiceNumber: "FK/1", lineItems: creditLines }),
      options({ documentType: "credit_note", correctedInvoice: { number: "FV/2026/12/007", issueDate: "2026-12-04" }, correctionReason: "Rabat" }),
    ],
    [
      "correction with KSeF number",
      input({ invoiceNumber: "FK/2", lineItems: creditLines }),
      options({
        documentType: "credit_note",
        correctedInvoice: { number: "FV/2026/12/007", issueDate: "2026-12-04", ksefNumber: `${SELLER_NIP}-20261204-0A1B2C-3D4E5F-A7` },
      }),
    ],
  ];

  it.each(cases)("%s", async (_name, data, opts) => {
    expect(await xsdErrors(generateKsefXml(data, opts))).toEqual([]);
  });
});

describe("assertKsefDocument", () => {
  it("allows invoices and credit notes of a Polish company", () => {
    expect(() => assertKsefDocument({ country: "PL" }, { documentType: "invoice" })).not.toThrow();
    expect(() => assertKsefDocument({ country: "pl" }, { documentType: "credit_note" })).not.toThrow();
  });

  it("refuses other countries and non-tax documents", () => {
    expect(() => assertKsefDocument({ country: "CZ" }, { documentType: "invoice" })).toThrow("ksef_poland_only");
    expect(() => assertKsefDocument({ country: "HU" }, { documentType: "invoice" })).toThrow("ksef_poland_only");
    expect(() => assertKsefDocument({ country: "PL" }, { documentType: "proforma" })).toThrow("ksef_invoice_only");
  });
});

describe("ksefOptions", () => {
  const now = new Date("2026-12-06T12:00:00Z");
  const base = {
    documentType: "invoice" as const,
    reverseCharge: false,
    paymentMethod: "bank_transfer" as const,
    paymentMethodLabel: null,
    status: "issued" as const,
    paidAt: null,
  };

  it("maps a plain invoice of a VAT payer", () => {
    expect(ksefOptions(base, { vatStatus: "payer" }, null, undefined, now)).toEqual({
      documentType: "invoice",
      correctedInvoice: undefined,
      reverseCharge: false,
      smallBusinessExempt: false,
      paymentMethod: "bank_transfer",
      paymentMethodLabel: null,
      paidAt: null,
      createdAt: now,
    });
  });

  it("treats a non-payer as exempt under art. 113 and passes reverse charge", () => {
    expect(ksefOptions(base, { vatStatus: "non_payer" }, null, undefined, now).smallBusinessExempt).toBe(true);
    expect(ksefOptions({ ...base, reverseCharge: true }, { vatStatus: "payer" }, null, undefined, now).reverseCharge).toBe(true);
  });

  it("dates a payment by the Polish calendar day and only when paid", () => {
    const paidAt = new Date("2026-12-04T23:30:00Z"); // 00:30 on 5 December in Warsaw
    expect(ksefOptions({ ...base, status: "paid", paidAt }, { vatStatus: "payer" }, null, undefined, now).paidAt).toBe("2026-12-05");
    expect(ksefOptions({ ...base, paidAt }, { vatStatus: "payer" }, null, undefined, now).paidAt).toBeNull();
  });

  it("names the corrected invoice of a credit note with the KSeF number the caller gave", () => {
    const related = { invoiceNumber: "FV/2026/12/007", issueDate: new Date("2026-12-04T00:00:00Z") };
    const opts = ksefOptions({ ...base, documentType: "credit_note" }, { vatStatus: "payer" }, related, "N-1", now);
    expect(opts.documentType).toBe("credit_note");
    expect(opts.correctedInvoice).toEqual({ number: "FV/2026/12/007", issueDate: "2026-12-04", ksefNumber: "N-1" });
    // An invoice's related document is its proforma, not a corrected invoice.
    expect(ksefOptions(base, { vatStatus: "payer" }, related, undefined, now).correctedInvoice).toBeUndefined();
  });
});

describe("generateKsefXml", () => {
  it("turns the generator's refusals into 400 codes", () => {
    const call = () => generateKsefXml(input({ currency: "EUR" }), options());
    expect(call).toThrow(BadRequestException);
    expect(call).toThrow("ksef_exchange_rate_missing");
  });
});
