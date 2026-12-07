/**
 * Thai 13-digit tax identification number (เลขประจำตัวผู้เสียภาษีอากร). Since
 * 2013 a juristic person's tax ID is its DBD registration number and an
 * individual's is the national ID number; both use the same check digit:
 * weights 13..2 over the first 12 digits, check = (11 - sum mod 11) mod 10.
 */
export function normalizeThTaxId(value: string): string {
  return value.replace(/[\s-]/g, '');
}

export function isValidThTaxId(value: string): boolean {
  const v = normalizeThTaxId(value);
  if (!/^\d{13}$/.test(v)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(v[i]) * (13 - i);
  return (11 - (sum % 11)) % 10 === Number(v[12]);
}

/**
 * Domestic account numbers are 10 digits at most banks; GSB and BAAC use 12.
 * There is no public check-digit scheme, so this checks the shape only.
 */
export function isValidThBankAccount(value: string): boolean {
  return /^(\d{10}|\d{12})$/.test(value.replace(/[\s-]/g, ''));
}

/**
 * The establishment that issues or receives a tax invoice: "สำนักงานใหญ่"
 * (head office) or the 5-digit branch number from the VAT registration
 * certificate. DG Notification on VAT No. 199, clauses 8 and 9, allows head
 * office written as 00000 and a branch as its 5 digits, so the number is
 * stored and the words are printed. "สาขาที่ 1" is accepted as 00001.
 */
export function normalizeThBranch(value: string): string {
  const v = value.trim();
  if (/^(สำนักงานใหญ่|สนญ\.?|head ?office|ho|hq)$/i.test(v)) return '00000';
  const digits = v.replace(/^(สาขาที่|สาขา|branch( no\.?)?)\s*/i, '').replace(/[\s-]/g, '');
  return /^\d{1,5}$/.test(digits) ? digits.padStart(5, '0') : digits;
}

export function isValidThBranch(value: string): boolean {
  return /^\d{5}$/.test(value);
}

/** The branch line as the notification words it, in Thai or English. */
export function formatThBranch(value: string, lang: string): string {
  const head = value === '00000';
  if (lang === 'th') return head ? 'สำนักงานใหญ่' : `สาขาที่ ${value}`;
  return head ? 'Head office' : `Branch No. ${value}`;
}
