import { describe, expect, it } from "vitest";
import {
  assertBalanced,
  fingerprint,
  imbalance,
  postBankPayment,
  postCashPayment,
  postExpense,
  postIssuedInvoice,
  reversalOf,
  type DraftEntry,
  type ExpenseInput,
  type IssuedInvoiceInput,
} from "./posting-rules";

/** "D 311.001 1770" per line, in the entry's order. */
const view = (e: DraftEntry) => e.lines.map((l) => `${l.side} ${l.account} ${l.amount}`);

const invoice = (over: Partial<IssuedInvoiceInput> = {}): IssuedInvoiceInput => ({
  id: "inv-1",
  number: "2026001",
  documentType: "invoice",
  date: "2026-03-14",
  currency: "CZK",
  rate: 1,
  vatStatus: "payer",
  buckets: [
    { ratePercent: 21, base: 1000, vat: 210 },
    { ratePercent: 12, base: 500, vat: 60 },
  ],
  ...over,
});

const expense = (over: Partial<ExpenseInput> = {}): ExpenseInput => ({
  id: "exp-1",
  documentRef: "FV-77",
  description: "Hosting",
  date: "2026-03-20",
  currency: "CZK",
  rate: 1,
  amount: 1210,
  vatRatePercent: 21,
  reverseCharge: false,
  category: "services",
  vatStatus: "payer",
  ...over,
});

describe("postIssuedInvoice", () => {
  it("splits a payer's invoice into revenue and output VAT by rate", () => {
    const e = postIssuedInvoice(invoice());
    expect(view(e)).toEqual(["D 311.001 1770", "C 602.001 1500", "C 343.221 210", "C 343.212 60"]);
    expect(e.date).toBe("2026-03-14");
    expect(e.documentRef).toBe("2026001");
    assertBalanced(e);
  });

  it("converts a foreign invoice at its rate per line and keeps the foreign amounts", () => {
    const e = postIssuedInvoice(invoice({ currency: "EUR", rate: 25.125, buckets: [{ ratePercent: 21, base: 100.1, vat: 21.02 }] }));
    expect(view(e)).toEqual(["D 311.001 3043.14", "C 602.001 2515.01", "C 343.221 528.13"]);
    expect(e.lines[0]).toMatchObject({ currency: "EUR", foreignAmount: 121.12, rate: 25.125 });
    assertBalanced(e);
  });

  it("puts everything into revenue for a company that is not a VAT payer", () => {
    const e = postIssuedInvoice(invoice({ vatStatus: "non_payer", buckets: [{ ratePercent: 21, base: 100, vat: 21 }] }));
    expect(view(e)).toEqual(["D 311.001 121", "C 602.001 121"]);
  });

  it("books no output VAT on a reverse-charge invoice", () => {
    const e = postIssuedInvoice(invoice({ buckets: [{ ratePercent: 21, base: 1000, vat: 0 }] }));
    expect(view(e)).toEqual(["D 311.001 1000", "C 602.001 1000"]);
  });

  it("posts a credit note on the same sides with minus amounts", () => {
    const e = postIssuedInvoice(invoice({ documentType: "credit_note", buckets: [{ ratePercent: 21, base: -400, vat: -84 }] }));
    expect(view(e)).toEqual(["D 311.001 -484", "C 602.001 -400", "C 343.221 -84"]);
    expect(e.description).toMatch(/^Opravný daňový doklad/);
    assertBalanced(e);
  });
});

describe("postExpense", () => {
  it("splits a payer's received invoice into cost and input VAT", () => {
    expect(view(postExpense(expense()))).toEqual(["D 518.001 1000", "D 343.121 210", "C 321.001 1210"]);
  });

  it("picks the cost account by category and the input VAT account by rate", () => {
    expect(view(postExpense(expense({ category: "fuel", amount: 560, vatRatePercent: 12 })))).toEqual(["D 501.003 500", "D 343.112 60", "C 321.001 560"]);
  });

  it("self-assesses reverse-charge VAT for a payer: both sides of 343, cost is the base", () => {
    const e = postExpense(expense({ currency: "EUR", rate: 25, amount: 200, reverseCharge: true, category: "software" }));
    expect(view(e)).toEqual(["D 518.002 5000", "D 343.121 1050", "C 321.001 5000", "C 343.221 1050"]);
    assertBalanced(e);
  });

  it("makes reverse-charge VAT a cost for an identified person (no deduction)", () => {
    const e = postExpense(expense({ currency: "EUR", rate: 25, amount: 200, reverseCharge: true, category: "software", vatStatus: "identified" }));
    expect(view(e)).toEqual(["D 518.002 6050", "C 321.001 5000", "C 343.221 1050"]);
    assertBalanced(e);
  });

  it("books the whole amount as cost for a non-payer", () => {
    expect(view(postExpense(expense({ vatStatus: "non_payer" })))).toEqual(["D 518.001 1210", "C 321.001 1210"]);
  });
});

describe("postBankPayment", () => {
  const payment = { transactionId: "tx-1", date: "2026-04-02", currency: "EUR", variableSymbol: "2026001" };

  it("books a kursový zisk when the receivable is paid at a higher rate", () => {
    const e = postBankPayment({ ...payment, amount: 121.12, paymentRate: 25.5, target: { kind: "invoice", number: "2026001", bookingRate: 25.125 } });
    expect(view(e)).toEqual(["D 221.002 3088.56", "C 311.001 3043.14", "C 663 45.42"]);
    assertBalanced(e);
  });

  it("books a kursová ztráta when it is paid at a lower rate", () => {
    const e = postBankPayment({ ...payment, amount: 121.12, paymentRate: 24.9, target: { kind: "invoice", number: "2026001", bookingRate: 25.125 } });
    expect(view(e)).toEqual(["D 221.002 3015.89", "C 311.001 3043.14", "D 563 27.25"]);
    assertBalanced(e);
  });

  it("clears a payable at its booking rate on an outgoing payment", () => {
    const e = postBankPayment({ ...payment, amount: -200, paymentRate: 25.3, target: { kind: "expense", number: "FV-77", bookingRate: 25 } });
    expect(view(e)).toEqual(["D 321.001 5000", "C 221.002 5060", "D 563 60"]);
    assertBalanced(e);
  });

  it("books a proforma payment as an advance received", () => {
    const e = postBankPayment({ ...payment, currency: "CZK", amount: 5000, paymentRate: 1, target: { kind: "proforma", number: "ZF1", bookingRate: 1 } });
    expect(view(e)).toEqual(["D 221.001 5000", "C 324 5000"]);
  });
});

describe("postCashPayment", () => {
  it("moves the receivable to the cash desk", () => {
    expect(view(postCashPayment({ invoiceId: "inv-1", number: "2026001", date: "2026-03-15", amount: 1770 }))).toEqual(["D 211.001 1770", "C 311.001 1770"]);
  });
});

describe("balance and corrections", () => {
  it("refuses an entry whose sides differ or that has a single line", () => {
    const e = postIssuedInvoice(invoice());
    expect(() => assertBalanced({ ...e, lines: [...e.lines.slice(0, -1), { ...e.lines.at(-1)!, amount: 60.01 }] })).toThrow(/journal_entry_unbalanced/);
    expect(() => assertBalanced({ ...e, lines: [{ account: "311.001", side: "D", amount: 0.01 }] })).toThrow(/journal_entry_unbalanced/);
  });

  it("reverses an entry with the same lines negated, which nets every account to zero", () => {
    const original = postIssuedInvoice(invoice({ currency: "EUR", rate: 25.125, buckets: [{ ratePercent: 21, base: 100.1, vat: 21.02 }] }));
    const storno = reversalOf(original, "2026-05-01");
    expect(view(storno)).toEqual(["D 311.001 -3043.14", "C 602.001 -2515.01", "C 343.221 -528.13"]);
    expect(storno.lines[0]).toMatchObject({ foreignAmount: -121.12, rate: 25.125 });
    expect(storno.date).toBe("2026-05-01");
    expect(imbalance(storno.lines)).toBe(0);
    expect(imbalance([...original.lines, ...storno.lines])).toBe(0);
  });

  it("fingerprints the day and the lines, not the wording", () => {
    const e = postIssuedInvoice(invoice());
    expect(fingerprint({ ...e, lines: [...e.lines].reverse() })).toBe(fingerprint(e));
    expect(fingerprint(postIssuedInvoice(invoice({ number: "renamed" })))).toBe(fingerprint(e));
    expect(fingerprint({ ...e, date: "2026-03-15" })).not.toBe(fingerprint(e));
    expect(fingerprint(postIssuedInvoice(invoice({ buckets: [{ ratePercent: 21, base: 1000, vat: 210 }] })))).not.toBe(fingerprint(e));
  });
});
