import { describe, expect, it } from "vitest";
import { digestIsEmpty, renderWeeklyDigest, type DigestData } from "./weekly-digest";
import { chosenTaxKinds, digestOffersTaxReturn, packDigestDeadlines } from "./weekly-digest.cron";

const base: DigestData = {
  companyName: "Novák Design",
  unpaidTotals: ["12 100,00 Kč", "500,00 €"],
  unpaidCount: 3,
  overdue: [{ number: "2026-0007", customer: "ACME s.r.o.", amount: "1 210,00 Kč", date: new Date("2026-10-01T00:00:00Z"), url: "https://x.cz/cs/invoices/7" }],
  overdueCount: 12,
  paid: [{ number: "2026-0005", customer: null, amount: "3 000,00 Kč", date: new Date("2026-10-09T10:00:00Z"), url: "https://x.cz/cs/invoices/5" }],
  paidTotals: ["3 000,00 Kč"],
  deadlines: [{ label: "DPH a kontrolní hlášení", date: new Date("2026-10-26T00:00:00Z"), conditional: true }],
  dashboardUrl: "https://x.cz/cs/dashboard",
  unsubscribeUrl: "https://x.cz/cs/unsubscribe/t",
};

describe("renderWeeklyDigest", () => {
  it("lists unpaid totals, overdue, last week's payments and deadlines", () => {
    const { subject, html, text } = renderWeeklyDigest(base, "cs");
    expect(subject).toBe("Týdenní přehled: Novák Design");
    expect(text).toContain("Neuhrazeno celkem: 12 100,00 Kč + 500,00 € (3 faktur)");
    expect(text).toContain("Po splatnosti (12)");
    expect(text).toContain("2026-0007 (https://x.cz/cs/invoices/7) · ACME s.r.o. · 1 210,00 Kč (splatnost 1. 10. 2026)");
    expect(text).toContain("a další 11…");
    expect(text).toContain("26. 10. 2026 · DPH a kontrolní hlášení (jen pokud se vás týká)");
    expect(html).toContain('href="https://x.cz/cs/unsubscribe/t"');
  });

  it("says so when nothing is unpaid or paid, in Slovak", () => {
    const { text } = renderWeeklyDigest({ ...base, unpaidCount: 0, unpaidTotals: [], overdue: [], overdueCount: 0, paid: [], paidTotals: [] }, "sk");
    expect(text).toContain("Všetky faktúry sú uhradené.");
    expect(text).toContain("Minulý týždeň neprišla žiadna platba.");
    expect(text).not.toContain("Po splatnosti");
  });

  it("is skipped when there is nothing to say", () => {
    expect(digestIsEmpty(base)).toBe(false);
    expect(digestIsEmpty({ ...base, unpaidCount: 0, paid: [], deadlines: [] })).toBe(true);
    expect(digestIsEmpty({ ...base, unpaidCount: 0, paid: [] })).toBe(false);
  });
});

describe("renderWeeklyDigest – tax-return line", () => {
  it("adds the link in spring when the cron passes one", () => {
    const { text, html } = renderWeeklyDigest({ ...base, taxReturn: { year: 2025, url: "https://x.cz/cs/reports/tax-return?year=2025" } }, "cs");
    expect(text).toContain("Daňové přiznání za 2025");
    expect(html).toContain('href="https://x.cz/cs/reports/tax-return?year=2025"');
    expect(renderWeeklyDigest({ ...base, taxReturn: { year: 2025, url: "https://x.cz" } }, "sk").text).toContain("Daňové priznanie za 2025");
  });

  it("no line without it", () => {
    expect(renderWeeklyDigest(base, "cs").text).not.toContain("Daňové přiznání");
    expect(renderWeeklyDigest({ ...base, taxReturn: null }, "en").text).not.toContain("Tax return");
  });
});

describe("chosenTaxKinds", () => {
  const profile = { country: "CZ", vatStatus: "non_payer", legalEntity: false } as const;
  it("uses the member's dashboard choice, dropping unknown kinds", () => {
    expect(chosenTaxKinds({ taxDeadlines: ["health", "bogus"] }, profile)).toEqual(["health"]);
    expect(chosenTaxKinds({ taxDeadlines: [] }, profile)).toEqual([]);
  });
  it("falls back to the defaults for the VAT status", () => {
    expect(chosenTaxKinds(null, profile).length).toBeGreaterThan(0);
    expect(chosenTaxKinds(null, profile)).not.toContain("vat_monthly");
  });
  it("gives a company outside CZ and SK no Czech deadlines", () => {
    expect(chosenTaxKinds(null, { ...profile, country: "DE" })).toEqual([]);
    expect(chosenTaxKinds({ taxDeadlines: ["health"] }, { ...profile, country: "PL" })).toEqual([]);
    expect(chosenTaxKinds({ taxDeadlines: ["health"] }, { ...profile, country: "SK" })).toEqual(["health"]);
  });
});

describe("packDigestDeadlines", () => {
  const gmbh = { country: "DE", vatStatus: "payer", legalEntity: true } as const;
  it("lists the pack's reviewed deadlines for the next 14 days in the email language", () => {
    const list = packDigestDeadlines(null, gmbh, new Date("2026-01-05T08:00:00Z"), "en");
    expect(list.map((d) => d.date.toISOString().slice(0, 10))).toContain("2026-01-12");
    expect(list.every((d) => d.date.getTime() <= new Date("2026-01-19T23:59:59Z").getTime())).toBe(true);
    expect(list[0]!.label).toMatch(/VAT/);
  });
  it("leaves out sole-trader prepayments for a company", () => {
    const soleTrader = packDigestDeadlines(null, { ...gmbh, legalEntity: false, vatStatus: "non_payer" }, new Date("2026-03-01T08:00:00Z"), "en");
    expect(soleTrader).toHaveLength(1);
    expect(packDigestDeadlines(null, { ...gmbh, vatStatus: "non_payer" }, new Date("2026-03-01T08:00:00Z"), "en")).toEqual([]);
  });
  it("is empty for CZ, which keeps the Czech calendar", () => {
    expect(packDigestDeadlines(null, { ...gmbh, country: "CZ" }, new Date("2026-01-05T08:00:00Z"), "cs")).toEqual([]);
  });
  const gb = { country: "GB", vatStatus: "payer", legalEntity: false } as const;
  // Monday 25 January 2027, 8:00 Prague.
  const now = new Date("2027-01-25T07:00:00Z");
  it("lists the pack's own deadlines for the next 14 days, defaults when nothing is saved", () => {
    const list = packDigestDeadlines(null, gb, now, "en");
    expect(list.map((d) => d.label)).toEqual(["Self Assessment online return and balancing payment", "VAT return and payment"]);
    expect(list.map((d) => d.date.getDate())).toEqual([31, 7]);
    // Not VAT-registered: no VAT by default.
    expect(packDigestDeadlines(null, { ...gb, vatStatus: "non_payer" }, now, "en")).toHaveLength(1);
  });
  it("follows the member's choice and ignores Czech kinds", () => {
    expect(packDigestDeadlines({ taxDeadlines: ["gb.vat_quarterly", "health"] }, gb, now, "en").map((d) => d.label)).toEqual(["VAT return and payment"]);
    expect(packDigestDeadlines({ taxDeadlines: ["health"] }, gb, now, "en")).toEqual([]);
  });
  it("marks an estimated date and gives CZ nothing", () => {
    const hk = { country: "HK", vatStatus: "non_payer", legalEntity: false } as const;
    expect(packDigestDeadlines(null, hk, new Date("2026-07-27T07:00:00Z"), "cs")[0]!.label).toContain("(orientační datum)");
    expect(packDigestDeadlines(null, { ...gb, country: "CZ" }, now, "cs")).toEqual([]);
  });
  it("leaves out what the company marked done or muted, as the card does", () => {
    const labels = (marks: { done: string[]; muted: string[] }) => packDigestDeadlines(null, gb, now, "en", marks).map((d) => d.label);
    expect(labels({ done: ["gb.vat_quarterly:2027-02-07"], muted: [] })).toEqual(["Self Assessment online return and balancing payment"]);
    expect(labels({ done: [], muted: ["gb.vat_quarterly"] })).toEqual(["Self Assessment online return and balancing payment"]);
    // A done mark of another occurrence keeps this one.
    expect(labels({ done: ["gb.vat_quarterly:2026-11-07"], muted: [] })).toHaveLength(2);
  });
});

describe("packDigestDeadlines with a holiday region", () => {
  it("moves the date off the canton's holidays", () => {
    // Q4 2026 MWST return: Monday 1 March 2027, a holiday in Neuchâtel only.
    const ch = { country: "CH", vatStatus: "payer", legalEntity: true } as const;
    const dates = (region: string | null) =>
      packDigestDeadlines({ taxDeadlines: ["ch.vat_return_quarterly"] }, { ...ch, region }, new Date("2027-02-22T07:00:00Z"), "en").map((d) => d.date.toISOString().slice(0, 10));
    expect(dates(null)).toEqual(["2027-03-01"]);
    expect(dates("CH-NE")).toEqual(["2027-03-02"]);
  });
});

describe("digestOffersTaxReturn", () => {
  it("points only Czech and Slovak companies to the tax-return basis", () => {
    expect(digestOffersTaxReturn("CZ")).toBe(true);
    expect(digestOffersTaxReturn("SK")).toBe(true);
    expect(digestOffersTaxReturn("DE")).toBe(false);
  });
});
