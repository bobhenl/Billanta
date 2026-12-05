import { describe, expect, it } from "vitest";
import { computeVatBreakdown } from "../invoices/invoice-total.util";
import { decideAutoIssue, marketplaceInternalNote, planInvoice, ratesIn, vatTreatment, type Seller } from "./marketplace-mapping";
import type { MarketplaceOrder } from "./marketplace.types";

const today = new Date("2026-12-05T10:00:00Z");
const czPayer: Seller = { country: "CZ", vatStatus: "payer", ossEnabled: false };

function order(patch: Partial<MarketplaceOrder> = {}, buyer: Partial<MarketplaceOrder["buyer"]> = {}): MarketplaceOrder {
  return {
    externalOrderId: "A-1",
    orderedAt: today,
    paidAt: today,
    currency: "CZK",
    buyer: { name: "Jana Nováková", companyName: null, email: "jana@example.cz", phone: null, street: "Dlouhá 1", city: "Praha", postalCode: "11000", country: "CZ", ico: null, dic: null, ...buyer },
    lines: [{ description: "Hrnek", quantity: 2, unitPrice: 242, vatRate: 21 }],
    shipping: { description: "Doprava", quantity: 1, unitPrice: 121, vatRate: null },
    prices: "gross",
    expectedTotal: 605,
    reviewReasons: [],
    ...patch,
  };
}

describe("vatTreatment", () => {
  it("tells domestic, EU B2B, EU B2C, OSS and export apart", () => {
    expect(vatTreatment(czPayer, "CZ", false)).toBe("domestic");
    expect(vatTreatment(czPayer, null, false)).toBe("domestic");
    expect(vatTreatment(czPayer, "PL", true)).toBe("eu_b2b");
    expect(vatTreatment(czPayer, "PL", false)).toBe("eu_b2c");
    expect(vatTreatment({ ...czPayer, ossEnabled: true }, "PL", false)).toBe("oss");
    // OSS only matters for a VAT payer.
    expect(vatTreatment({ ...czPayer, ossEnabled: true, vatStatus: "non_payer" }, "PL", false)).toBe("eu_b2c");
    expect(vatTreatment(czPayer, "GB", false)).toBe("export");
  });
});

describe("ratesIn", () => {
  it("uses VAT_RATES for CZ and SK and the country pack elsewhere, standard rate first", () => {
    expect(ratesIn("CZ", today)?.[0]).toBe(21);
    expect(ratesIn("SK", today)?.[0]).toBe(23);
    expect(ratesIn("PL", today)?.[0]).toBe(23);
    expect(ratesIn("XX", today)).toBeNull();
  });
});

describe("planInvoice", () => {
  it("turns a clean domestic paid order into net lines that add up to what the buyer paid", () => {
    const plan = planInvoice(order(), czPayer, today);
    expect(plan.reasons).toEqual([]);
    expect(plan.treatment).toBe("domestic");
    expect(plan.lines).toEqual([
      { description: "Hrnek", quantity: "2", unitPrice: "200.0000", vatRate: "21.00", code: null },
      // Shipping follows the rate of the goods.
      { description: "Doprava", quantity: "1", unitPrice: "100.0000", vatRate: "21.00", code: null },
    ]);
    expect(plan.total).toBe(605);
  });

  it("nudges net prices so a gross price that does not divide evenly still adds up", () => {
    // 3 × 1.45: the plain net price 1.1983 would make 4.34.
    const plan = planInvoice(order({ lines: [{ description: "Kabel", quantity: 3, unitPrice: 1.45, vatRate: 21 }], shipping: null, expectedTotal: 4.35 }), czPayer, today);
    expect(plan.reasons).toEqual([]);
    expect(plan.lines[0].unitPrice).not.toBe("1.1983");
    expect(plan.total).toBe(4.35);
    expect(computeVatBreakdown(plan.lines).totalWithVat).toBe(4.35);
  });

  it("flags a gross total that no two-decimal base can reach instead of issuing a wrong amount", () => {
    // 1000 pieces: a 0.0001 step in the unit price moves the base by 0.10, so 1000.00 falls between 999.94 and 1000.07.
    const plan = planInvoice(order({ lines: [{ description: "Drobnost", quantity: 1000, unitPrice: 1, vatRate: 21 }], shipping: null, expectedTotal: 1000 }), czPayer, today);
    expect(plan.reasons).toContain("rounding_difference");
    expect(plan.reasons).toContain("total_mismatch");
  });

  it("assumes the standard rate when the marketplace states none or one that does not exist here", () => {
    expect(planInvoice(order({ lines: [{ description: "X", quantity: 2, unitPrice: 242, vatRate: null }] }), czPayer, today).reasons).toEqual(["vat_rate_missing"]);
    const plan = planInvoice(order({ lines: [{ description: "X", quantity: 2, unitPrice: 242, vatRate: 23 }] }), czPayer, today);
    expect(plan.reasons).toEqual(["vat_rate_unexpected"]);
    expect(plan.lines[0].vatRate).toBe("21.00");
  });

  it("splits nothing on its own when goods have several rates, but sends shipping to review", () => {
    const plan = planInvoice(
      order({
        lines: [
          { description: "Kniha", quantity: 1, unitPrice: 112, vatRate: 12 },
          { description: "Hrnek", quantity: 1, unitPrice: 121, vatRate: 21 },
        ],
        shipping: { description: "Doprava", quantity: 1, unitPrice: 121, vatRate: null },
        expectedTotal: 354,
      }),
      czPayer,
      today,
    );
    expect(plan.reasons).toEqual(["shipping_mixed_rates"]);
    expect(plan.lines[2].vatRate).toBe("21.00");
  });

  it("charges no VAT for a non-payer and keeps the gross price as the price", () => {
    const plan = planInvoice(order(), { ...czPayer, vatStatus: "non_payer" }, today);
    expect(plan.reasons).toEqual([]);
    expect(plan.lines.map((l) => [l.unitPrice, l.vatRate])).toEqual([
      ["242.0000", null],
      ["121.0000", null],
    ]);
    expect(plan.total).toBe(605);
  });

  it("sends an EU business buyer to review for reverse charge", () => {
    const plan = planInvoice(order({}, { country: "PL", companyName: "Firma Sp. z o.o.", name: "Firma Sp. z o.o.", dic: "PL5260250995" }), czPayer, today);
    expect(plan.treatment).toBe("eu_b2b");
    expect(plan.b2b).toBe(true);
    expect(plan.reasons).toEqual(["eu_b2b_cross_border"]);
  });

  it("uses the destination's standard rate under OSS, always with a review", () => {
    const plan = planInvoice(order({ lines: [{ description: "Hrnek", quantity: 1, unitPrice: 123, vatRate: 21 }], shipping: null, expectedTotal: 123 }, { country: "PL" }), { ...czPayer, ossEnabled: true }, today);
    expect(plan.treatment).toBe("oss");
    expect(plan.lines[0]).toMatchObject({ vatRate: "23.00", unitPrice: "100.0000" });
    expect(plan.reasons).toEqual(["oss_rate"]);
  });

  it("flags an EU consumer sale without OSS and an export outside the EU", () => {
    expect(planInvoice(order({}, { country: "DE" }), czPayer, today).reasons).toEqual(["eu_b2c_cross_border"]);
    expect(planInvoice(order({}, { country: "UA" }), czPayer, today).reasons).toEqual(["export_outside_eu"]);
  });

  it("collects every missing piece instead of guessing", () => {
    const plan = planInvoice(order({ paidAt: null, lines: [], shipping: null, expectedTotal: 0 }, { name: " ", country: null, companyName: "Firma s.r.o." }), czPayer, today);
    expect(plan.reasons).toEqual(expect.arrayContaining(["not_paid", "buyer_name_missing", "buyer_country_missing", "company_without_vat_id", "no_lines"]));
  });

  it("flags a total that differs from what the marketplace says the buyer paid", () => {
    expect(planInvoice(order({ expectedTotal: 600 }), czPayer, today).reasons).toEqual(["total_mismatch"]);
  });

  it("keeps the adapter's own reasons", () => {
    expect(planInvoice(order({ reviewReasons: ["discount_applied"] }), czPayer, today).reasons).toEqual(["discount_applied"]);
  });

  it("takes net prices as they are", () => {
    const plan = planInvoice(order({ prices: "net", lines: [{ description: "X", quantity: 1, unitPrice: 100, vatRate: 21 }], shipping: null, expectedTotal: null }), czPayer, today);
    expect(plan.lines[0].unitPrice).toBe("100.0000");
    expect(plan.total).toBe(121);
  });
});

describe("decideAutoIssue", () => {
  const base = { autoIssue: true, issuerId: "u1", reasons: [] as string[], issuedToday: 0, dailyCap: 20 };

  it("issues a clean order within the cap", () => {
    expect(decideAutoIssue(base)).toEqual({ issue: true });
  });

  it("falls back to a draft with the reason", () => {
    expect(decideAutoIssue({ ...base, autoIssue: false })).toEqual({ issue: false, note: "off" });
    expect(decideAutoIssue({ ...base, issuerId: null })).toEqual({ issue: false, note: "no_issuer" });
    expect(decideAutoIssue({ ...base, reasons: ["not_paid"] })).toEqual({ issue: false, note: "review_needed" });
    expect(decideAutoIssue({ ...base, issuedToday: 20 })).toEqual({ issue: false, note: "daily_cap" });
  });
});

describe("marketplaceInternalNote", () => {
  it("says where the order came from and what to check", () => {
    const note = marketplaceInternalNote({ marketplaceName: "Allegro", externalOrderId: "A-1", reasons: ["not_paid"], email: "jana@example.cz" });
    expect(note).toContain("Allegro");
    expect(note).toContain("A-1");
    expect(note).toContain("jana@example.cz");
    expect(note.split("\n")).toHaveLength(3);
  });
});
