import { DOCUMENT_INTL_LOCALE, documentLanguageOf, type DocumentLanguage } from "@faktur/cz-compliance";

export type DocLang = DocumentLanguage;

/**
 * Numbers and dates on a document follow its language, not the company's:
 * cs / sk print 1 234,56 and 5. 12. 2026, English 1,234.56 and 5 Dec 2026
 * (a spelled month, since 05/12 reads differently in the US and the UK),
 * German 1.234,56 and 05.12.2026, and so on (DOCUMENT_INTL_LOCALE).
 */
type Doc = { language?: string | null } | null | undefined;

export const docLangOf = (doc: Doc): DocLang => documentLanguageOf(doc?.language);

export const docNumber = (doc: Doc, n: number, opts: Intl.NumberFormatOptions = { maximumFractionDigits: 3 }): string =>
  n.toLocaleString(DOCUMENT_INTL_LOCALE[docLangOf(doc)], opts);

/**
 * `numeric` is the short form of cs / sk (05. 12. 2026); English always
 * spells the month. The other languages always print a two-digit day and
 * month, the form their invoices use (05.12.2026, 05/12/2026, 2026. 10. 05.).
 */
export function docDate(doc: Doc, d: Date, opts: { timeZone?: string; numeric?: boolean } = {}): string {
  const lang = docLangOf(doc);
  const style: Intl.DateTimeFormatOptions =
    lang === "en"
      ? { day: "numeric", month: "short", year: "numeric" }
      : opts.numeric || (lang !== "cs" && lang !== "sk")
        ? { year: "numeric", month: "2-digit", day: "2-digit" }
        : {};
  return new Date(d).toLocaleDateString(DOCUMENT_INTL_LOCALE[lang], { ...style, ...(opts.timeZone && { timeZone: opts.timeZone }) });
}
