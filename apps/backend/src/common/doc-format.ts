export type DocLang = "cs" | "sk" | "en";

/**
 * Numbers and dates on a document follow its language, not the company's:
 * cs / sk print 1 234,56 and 5. 12. 2026, English 1,234.56 and 5 Dec 2026
 * (a spelled month, since 05/12 reads differently in the US and the UK).
 */
const INTL_LOCALE: Record<DocLang, string> = { cs: "cs-CZ", sk: "sk-SK", en: "en-GB" };

type Doc = { language?: string | null } | null | undefined;

export const docLangOf = (doc: Doc): DocLang => (doc?.language === "sk" || doc?.language === "en" ? doc.language : "cs");

export const docNumber = (doc: Doc, n: number, opts: Intl.NumberFormatOptions = { maximumFractionDigits: 3 }): string =>
  n.toLocaleString(INTL_LOCALE[docLangOf(doc)], opts);

/** `numeric` is the short form of cs / sk (05. 12. 2026); English always spells the month. */
export function docDate(doc: Doc, d: Date, opts: { timeZone?: string; numeric?: boolean } = {}): string {
  const lang = docLangOf(doc);
  const style: Intl.DateTimeFormatOptions =
    lang === "en" ? { day: "numeric", month: "short", year: "numeric" } : opts.numeric ? { year: "numeric", month: "2-digit", day: "2-digit" } : {};
  return new Date(d).toLocaleDateString(INTL_LOCALE[lang], { ...style, ...(opts.timeZone && { timeZone: opts.timeZone }) });
}
