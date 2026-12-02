import { describe, expect, it } from "vitest";
import { expenseFromPayment, type ExpenseTemplate } from "./expense-from-payment";

const tx = {
  transactionDate: new Date("2026-12-01T00:00:00Z"),
  amount: "-142.36",
  currency: "CZK",
  counterpartyName: "Google *ads1312851768",
  message: "Google *ads1312851768",
};

const google: ExpenseTemplate = {
  paymentDate: new Date("2026-11-01T00:00:00Z"),
  supplierNameRaw: "Google Ireland Limited",
  supplierContactId: null,
  supplierIco: null,
  supplierDic: "IE6388047V",
  description: "Google Ads – reklama 10/2026",
  vatRate: "21.00",
  category: "marketing",
  expenseDate: new Date("2026-10-31T11:00:00Z"),
  reverseCharge: true,
  reverseChargeCode: null,
  note: "Přenesená daňová povinnost",
};

describe("expenseFromPayment", () => {
  it("repeats last month's bill for the new month", () => {
    const e = expenseFromPayment(tx, google);
    expect(e).toMatchObject({
      supplierNameRaw: "Google Ireland Limited",
      supplierDic: "IE6388047V",
      description: "Google Ads – reklama 11/2026",
      amount: 142.36,
      vatRate: 21,
      reverseCharge: true,
      category: "marketing",
      note: "Přenesená daňová povinnost",
      paidAt: tx.transactionDate,
    });
    expect(e.expenseDate.toISOString()).toBe("2026-11-30T11:00:00.000Z");
  });

  it("keeps the payment date when the template was matched long after the bill", () => {
    const e = expenseFromPayment(tx, { ...google, paymentDate: new Date("2026-12-20T00:00:00Z") });
    expect(e.expenseDate).toEqual(tx.transactionDate);
    expect(e.description).toBe("Google Ads – reklama 12/2026");
  });

  it("makes a bare draft without a template", () => {
    const e = expenseFromPayment({ ...tx, counterpartyName: null }, null);
    expect(e).toMatchObject({ supplierNameRaw: null, description: "Google *ads1312851768", amount: 142.36, vatRate: 0, currency: "CZK" });
    expect(e.reverseCharge).toBeUndefined();
  });
});
