import type { CreateExpenseDto } from "../expenses/dto/create-expense.dto";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface OutgoingPayment {
  transactionDate: Date;
  amount: string;
  currency: string;
  counterpartyName: string | null;
  message: string | null;
}

/** An earlier expense from the same counterparty and the payment it was matched to. */
export interface ExpenseTemplate {
  paymentDate: Date;
  supplierNameRaw: string | null;
  supplierContactId: string | null;
  supplierIco: string | null;
  supplierDic: string | null;
  description: string;
  vatRate: string;
  category: string | null;
  expenseDate: Date;
  reverseCharge: boolean;
  reverseChargeCode: string | null;
  note: string | null;
}

const monthTag = (d: Date) => `${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;

/**
 * "Vytvořit výdaj z platby". With a template the expense repeats it (a monthly
 * bill: same supplier, VAT, reverse charge), keeps the same distance between
 * the expense date and the payment (Google bills the last day of the month and
 * charges on the 1st), and moves a "10/2026" in the description to the new
 * month. Without one it is a bare draft like a draft_expense rule makes.
 * Either way a person checks it before it counts as reviewed.
 */
export function expenseFromPayment(tx: OutgoingPayment, template: ExpenseTemplate | null): CreateExpenseDto {
  const amount = Math.abs(Number(tx.amount));
  if (!template) {
    return {
      supplierNameRaw: tx.counterpartyName?.slice(0, 200) || null,
      description: (tx.message || tx.counterpartyName || "Platba").slice(0, 500),
      amount,
      vatRate: 0,
      currency: tx.currency,
      expenseDate: tx.transactionDate,
      paidAt: tx.transactionDate,
    } as CreateExpenseDto;
  }
  // Only a lag of up to a month is a billing pattern; a template matched by hand long after is not.
  const lag = template.paymentDate.getTime() - template.expenseDate.getTime();
  const expenseDate = lag > 0 && lag <= 31 * DAY_MS ? new Date(tx.transactionDate.getTime() - lag) : tx.transactionDate;
  return {
    supplierContactId: template.supplierContactId,
    supplierNameRaw: template.supplierNameRaw,
    supplierIco: template.supplierIco,
    supplierDic: template.supplierDic,
    description: template.description.split(monthTag(template.expenseDate)).join(monthTag(expenseDate)).slice(0, 500),
    amount,
    vatRate: Number(template.vatRate),
    currency: tx.currency,
    expenseDate,
    category: template.category,
    reverseCharge: template.reverseCharge,
    reverseChargeCode: template.reverseChargeCode,
    paidAt: tx.transactionDate,
    note: template.note,
  } as CreateExpenseDto;
}
