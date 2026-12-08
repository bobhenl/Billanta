import { countryPack, isValidIban, standardVatRate, taxIdFields } from "@faktur/cz-compliance";
import { describe, expect, it } from "vitest";
import { issueRefusal } from "../../invoices/issue-requirements";
import { buildBankTransactions, buildDemoDataset, PACK_DEMO_KINDS, type SeededInvoice } from "./index";

const NOW = new Date("2026-10-18T14:30:00Z");
const DAY = NOW.toISOString().slice(0, 10);

// Real brands must never show up in the made-up data (same list as dataset.spec.ts).
const DENYLIST = ["alza", "rohlik", "seznam", "o2", "vodafone", "t-mobile", "orlen", "shell", "ikea", "adobe", "google", "microsoft", "slovnaft", "tesco", "lidl", "kaufland"];

// The safe-now pack countries plus the US and Canada.
const PACK_COUNTRIES = ["GB", "US", "AU", "IE", "NZ", "CA", "DE", "AT", "NL", "CY", "DK", "EE", "FI", "LT", "LU", "LV", "MT", "SE", "CH", "LI", "HK"];

describe.each(PACK_COUNTRIES.flatMap((c) => PACK_DEMO_KINDS.map((k) => [c, k] as const)))("pack demo %s %s", (country, kind) => {
  // A Czech site language must not turn a pack demo Czech.
  const ds = buildDemoDataset(kind, NOW, "cs", country);
  const pack = countryPack(country)!;

  it("is a company of that country, in English and its currency", () => {
    expect(ds.language).toBe("en");
    expect(ds.supplier.country).toBe(country);
    expect(ds.supplier.home).toBe(pack.currency);
    expect(ds.supplier.tenant.address_country).toBe(country);
    expect(ds.invoices.every((i) => i.language === "en" && i.currency === pack.currency)).toBe(true);
    expect(ds.expenses.every((e) => e.currency === pack.currency)).toBe(true);
    expect(ds.contacts.every((c) => c.addressCountry === country)).toBe(true);
  });

  it("charges the pack's standard rate, and only as a registered company", () => {
    const rate = standardVatRate(country, DAY);
    const expected = kind === "intl_company" && pack.indirectTax.kind !== "none" && rate ? rate : null;
    expect(ds.supplier.vatRate).toBe(expected);
    expect(ds.supplier.payer).toBe(expected != null);
    // Some packs (AU's ABN) have no separate VAT ID: the company number covers it.
    const hasVatId = taxIdFields(country).some((f) => f.column === "dic");
    expect(ds.supplier.tenant.dic != null).toBe(expected != null && hasVatId);
    for (const l of [...ds.invoices.flatMap((i) => i.lines), ...ds.recurring.flatMap((r) => r.lines)]) expect(l.vatRate).toBe(expected);
  });

  it("issues every document through the law check (InvoicesService.issue)", () => {
    const t = ds.supplier.tenant;
    const tenant = {
      legalName: t.legal_name,
      ico: t.ico,
      dic: t.dic,
      dicVatPayer: ds.supplier.payer,
      vatStatus: t.vat_status,
      addressStreet: t.address_street,
      addressCity: t.address_city,
      addressPostalCode: t.address_postal_code,
      addressCountry: t.address_country,
      country,
      registryNote: t.registry_note,
      taxIds: ds.supplier.taxIds ?? {},
    } as never;
    // A conversion takes its lines from the source document, checked on its own.
    for (const i of ds.invoices.filter((d) => d.state !== "draft" && d.state !== "ai_draft" && !d.convertFrom)) {
      const contact = ds.contacts.find((c) => c.key === i.contactKey) as never;
      const lines = i.lines.map((l) => ({ description: l.description, quantity: String(l.quantity), unitPrice: String(l.unitPrice), vatRate: l.vatRate == null ? null : String(l.vatRate) })) as never[];
      const invoice = { documentType: i.documentType, reverseCharge: i.reverseCharge, currency: i.currency, encAmounts: null } as never;
      const rate = i.exchangeRate == null ? null : i.exchangeRate.toFixed(10);
      expect(issueRefusal(invoice, tenant, contact, lines, rate)?.getResponse() ?? null, i.key).toBeNull();
    }
  });

  it("covers every document state", () => {
    const states = new Set(ds.invoices.map((i) => i.state));
    for (const s of ["draft", "ai_draft", "issued", "partial", "paid", "cancelled", "quote_open", "quote_accepted", "quote_rejected", "quote_expired"] as const) {
      expect(states, s).toContain(s);
    }
    expect([...new Set(ds.invoices.map((i) => i.documentType))].sort()).toEqual(["credit_note", "invoice", "proforma", "quote"]);
  });

  it("has invoices overdue by a few days, weeks and months", () => {
    const overdueDays = ds.invoices
      .filter((i) => i.state === "issued" && i.documentType === "invoice" && i.dueDate < NOW)
      .map((i) => Math.round((NOW.getTime() - i.dueDate.getTime()) / 86_400_000));
    expect(overdueDays.some((d) => d <= 5)).toBe(true);
    expect(overdueDays.some((d) => d > 10 && d < 30)).toBe(true);
    expect(overdueDays.some((d) => d > 60)).toBe(true);
  });

  it("uses only known contacts, earlier sources and no future dates", () => {
    const contactKeys = new Set(ds.contacts.map((c) => c.key));
    for (const i of ds.invoices) expect(contactKeys, i.key).toContain(i.contactKey);
    for (const p of ds.time.projects) expect(contactKeys).toContain(p.contactKey);
    for (const r of ds.recurring) expect(contactKeys).toContain(r.contactKey);
    for (const i of ds.invoices.filter((x) => x.convertFrom)) {
      expect(ds.invoices.find((x) => x.key === i.convertFrom)!.issueDate.getTime()).toBeLessThan(i.issueDate.getTime());
    }
    for (const i of ds.invoices) {
      expect(i.issueDate.getTime()).toBeLessThanOrEqual(NOW.getTime());
      if (i.paidAt) expect(i.paidAt.getTime()).toBeLessThanOrEqual(NOW.getTime());
    }
    for (const t of ds.time.entries) expect(t.startedAt.getTime()).toBeLessThan(NOW.getTime());
    for (const r of ds.recurring) expect(r.nextRunDate.getTime()).toBeGreaterThan(NOW.getTime());
  });

  it("gives IDs that pass the pack's checks but are not its published examples", () => {
    const fields = taxIdFields(country);
    const check = (column: "ico" | "dic", value: string | null) => {
      if (value == null) return;
      const f = fields.find((x) => x.column === column)!;
      expect(f.validate(value), `${column} ${value}`).toBe(true);
      expect(value).not.toBe(f.normalize(f.example));
    };
    check("ico", ds.supplier.tenant.ico);
    check("dic", ds.supplier.tenant.dic);
    for (const c of ds.contacts) {
      check("ico", c.ico);
      check("dic", c.dic);
    }
    for (const b of ds.supplier.bank) if (b.iban) expect(isValidIban(b.iban), b.iban).toBe(true);
    for (const e of [ds.supplier.tenant.email, ...ds.contacts.map((c) => c.email!)]) expect(e).toMatch(/^[a-z0-9.-]+@[a-z0-9-]+\.example$/);
  });

  it("names no real brand and never uses the long dash", () => {
    const text = JSON.stringify(ds);
    for (const brand of DENYLIST) expect(text.toLowerCase(), brand).not.toMatch(new RegExp("\\b" + brand + "\\b"));
    expect(text).not.toContain("—");
  });

  it("builds a statement in the company's currency", () => {
    const seeded: SeededInvoice[] = ds.invoices
      .filter((i) => !["draft", "ai_draft"].includes(i.state))
      .map((spec, n) => ({ spec, id: "id-" + n, variableSymbol: String(2026000 + n), total: 1000, counterpartyName: spec.contactKey }));
    const tx = buildBankTransactions(ds.supplier, NOW, seeded, ds.language);
    expect([...new Set(tx.map((t) => t.status))].sort()).toEqual(["ignored", "matched", "unmatched"]);
    expect(tx.every((t) => t.currency === pack.currency)).toBe(true);
  });
});

describe("pack demo", () => {
  it("needs a country", () => {
    expect(() => buildDemoDataset("intl_company", NOW)).toThrow();
  });

  it("differs per country", () => {
    const gb = buildDemoDataset("intl_company", NOW, "en", "GB");
    const au = buildDemoDataset("intl_company", NOW, "en", "AU");
    expect([gb.supplier.home, gb.supplier.vatRate]).toEqual(["GBP", 20]);
    expect([au.supplier.home, au.supplier.vatRate]).toEqual(["AUD", 10]);
    expect(gb.supplier.tenant.legal_name).not.toBe(au.supplier.tenant.legal_name);
    expect(buildDemoDataset("intl_company", NOW, "en", "US").supplier.vatRate).toBeNull();
  });

  it("keeps the CZ and SK kinds as they were", () => {
    const cz = buildDemoDataset("cz_vat_sro", NOW);
    expect([cz.supplier.country, cz.supplier.home, cz.language]).toEqual(["CZ", "CZK", "cs"]);
    expect(buildDemoDataset("sk_vat_sro", NOW).supplier.country).toBe("SK");
  });
});
