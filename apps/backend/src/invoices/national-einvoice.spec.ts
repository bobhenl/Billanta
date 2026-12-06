import { BadRequestException } from "@nestjs/common";
import { describe, expect, it } from "vitest";
import type { IsdocInvoiceInput } from "@faktur/cz-compliance";
import { buildNationalEInvoice, fatturaPaProgressive, type NationalEInvoiceSource } from "./national-einvoice";

// Fictitious companies: valid check digits, nobody real behind them.
const IT_INPUT: IsdocInvoiceInput = {
  invoiceNumber: "2027/15",
  issueDate: "2027-02-10",
  dueDate: "2027-03-12",
  taxableSupplyDate: "2027-02-10",
  currency: "EUR",
  localCurrency: "EUR",
  supplier: {
    legalName: "Esempio Software S.r.l.",
    dic: "12345670587",
    isVatPayer: true,
    address: { street: "Via Inventata 1", city: "Milano", postalCode: "20121", countryCode: "IT" },
  },
  customer: {
    legalName: "Cliente Immaginario S.p.A.",
    dic: "IT76543210157",
    isVatPayer: true,
    address: { street: "Corso Fittizio 9", city: "Torino", postalCode: "10121", countryCode: "IT" },
  },
  lineItems: [{ description: "Consulenza", quantity: 2, unit: "h", unitPriceWithoutVat: 100, vatRate: "base", vatRatePercent: 22 }],
  totals: { totalWithoutVat: 200, totalVat: 44, totalWithVat: 244, vatRecapitulation: [] },
};

function source(over: Partial<NationalEInvoiceSource> = {}): NationalEInvoiceSource {
  return {
    invoice: { invoiceNumber: IT_INPUT.invoiceNumber },
    tenant: { country: "IT", taxIds: {} },
    contact: { taxIds: { sdi: "ABC1234" }, isPerson: false },
    input: IT_INPUT,
    options: { documentType: "invoice" },
    ...over,
  };
}

const NOW = new Date("2027-02-10T09:00:00Z");

describe("buildNationalEInvoice", () => {
  it("builds FatturaPA for an Italian company with the buyer's SDI code from the contact", () => {
    const { filename, xml } = buildNationalEInvoice("fatturapa", source(), { now: NOW });
    expect(filename).toBe(`IT12345670587_${fatturaPaProgressive(NOW)}.xml`);
    expect(xml).toContain("<CodiceDestinatario>ABC1234</CodiceDestinatario>");
    expect(xml).toContain(`<ProgressivoInvio>${fatturaPaProgressive(NOW)}</ProgressivoInvio>`);
  });

  it("uses the seller's codice fiscale from the company's tax ids", () => {
    const cf = "RSSMRA85T10A562S";
    const { filename, xml } = buildNationalEInvoice("fatturapa", source({ tenant: { country: "IT", taxIds: { tax: cf } } }), { now: NOW });
    expect(filename.startsWith(`IT${cf}_`)).toBe(true);
    expect(xml).toContain(`<CodiceFiscale>${cf}</CodiceFiscale>`);
  });

  it("refuses a company of another country", () => {
    expect(() => buildNationalEInvoice("fatturapa", source({ tenant: { country: "CZ", taxIds: {} } }))).toThrow("country_not_supported");
    expect(() => buildNationalEInvoice("ro-efactura", source())).toThrow("country_not_supported");
  });

  it("turns a generator refusal into a 400 with its code", () => {
    const abroad = { ...IT_INPUT, customer: { ...IT_INPUT.customer, dic: "DE136695976", address: { ...IT_INPUT.customer.address, countryCode: "DE" } } };
    expect(() => buildNationalEInvoice("fatturapa", source({ input: abroad, options: { reverseCharge: true } }))).toThrow("fatturapa_supply_kind_required");
    expect(() => buildNationalEInvoice("fatturapa", source({ input: abroad, options: { reverseCharge: true } }))).toThrow(BadRequestException);
    const xml = buildNationalEInvoice("fatturapa", source({ input: abroad, options: { reverseCharge: true } }), { supply: "services" }).xml;
    expect(xml).toContain("<Natura>N2.1</Natura>");
  });

  it("builds RO e-Factura for a Romanian company", () => {
    const ro: IsdocInvoiceInput = {
      ...IT_INPUT,
      invoiceNumber: "FCT 7",
      currency: "RON",
      localCurrency: "RON",
      supplier: { legalName: "Exemplu SRL", ico: "11223344", dic: "RO11223344", isVatPayer: true, address: { street: "Strada A 1", city: "Cluj-Napoca", postalCode: "400001", countryCode: "RO" } },
      customer: { legalName: "Ion Popescu", address: { street: "Strada B 2", city: "Iași", postalCode: "700259", countryCode: "RO" } },
      lineItems: [{ ...IT_INPUT.lineItems[0]!, vatRatePercent: 21 }],
    };
    const { filename, xml } = buildNationalEInvoice("ro-efactura", source({ tenant: { country: "RO", taxIds: {} }, input: ro, contact: { taxIds: {}, isPerson: true } }));
    expect(filename).toBe("FCT_7.ro-efactura.xml");
    expect(xml).toContain("CIUS-RO:1.0.1");
    expect(xml).toContain("<cbc:CompanyID>0000000000000</cbc:CompanyID>");
    expect(() => buildNationalEInvoice("ro-efactura", source({ tenant: { country: "RO", taxIds: {} }, input: ro, contact: { taxIds: {}, isPerson: false } }))).toThrow(
      "ro_customer_id_missing",
    );
  });
});

describe("fatturaPaProgressive", () => {
  it("is five base-36 characters that change every second", () => {
    expect(fatturaPaProgressive(NOW)).toMatch(/^[0-9A-Z]{5}$/);
    expect(fatturaPaProgressive(new Date(NOW.getTime() + 1000))).not.toBe(fatturaPaProgressive(NOW));
  });
});
