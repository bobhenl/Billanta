/**
 * Korean business registration number (사업자등록번호), 10 digits printed
 * XXX-XX-XXXXX. The last digit is a check digit: weights 1,3,7,1,3,7,1,3,5
 * over the first nine digits, plus the tens of (9th digit × 5), and the
 * check digit takes the sum to the next multiple of ten.
 *
 * The NTS does not publish the algorithm; this is the widely used public
 * one (see the KR pack caveats). The authoritative test is the NTS status
 * lookup on Hometax.
 */
export function normalizeKrBusinessNumber(value: string): string {
  return value.replace(/[\s-]/g, '');
}

const WEIGHTS = [1, 3, 7, 1, 3, 7, 1, 3, 5] as const;

export function isValidKrBusinessNumber(value: string): boolean {
  const v = normalizeKrBusinessNumber(value);
  if (!/^\d{10}$/.test(v)) return false;
  const d = [...v].map(Number);
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += d[i]! * WEIGHTS[i]!;
  sum += Math.floor((d[8]! * 5) / 10);
  return (10 - (sum % 10)) % 10 === d[9];
}

/** XXX-XX-XXXXX, the way the number is printed on a tax invoice. */
export function formatKrBusinessNumber(value: string): string {
  const v = normalizeKrBusinessNumber(value);
  return /^\d{10}$/.test(v) ? `${v.slice(0, 3)}-${v.slice(3, 5)}-${v.slice(5)}` : value;
}
