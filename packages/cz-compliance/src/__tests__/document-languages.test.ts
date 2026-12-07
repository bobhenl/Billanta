import { describe, expect, it } from 'vitest';
import {
  COUNTRY_PACKS,
  DOCUMENT_INTL_LOCALE,
  DOCUMENT_LANGUAGES,
  DOCUMENT_LANGUAGE_NAMES,
  countryDocumentLanguage,
  documentLanguageOf,
  documentSiteLocale,
  isDocumentLanguage,
} from '../index.js';

describe('document languages', () => {
  it('reads stored codes and keeps unknown ones Czech, as before', () => {
    expect(documentLanguageOf('de')).toBe('de');
    expect(documentLanguageOf(' FR ')).toBe('fr');
    expect(documentLanguageOf('xx')).toBe('cs');
    expect(documentLanguageOf(null)).toBe('cs');
    expect(isDocumentLanguage('ar')).toBe(false);
  });

  it('has a name and an Intl locale for every language', () => {
    for (const lang of DOCUMENT_LANGUAGES) {
      expect(DOCUMENT_LANGUAGE_NAMES[lang]).toBeTruthy();
      expect(DOCUMENT_INTL_LOCALE[lang].startsWith(lang)).toBe(true);
    }
  });

  it('links only to the always-routed site locales', () => {
    expect(documentSiteLocale('sk')).toBe('sk');
    expect(documentSiteLocale('cs')).toBe('cs');
    expect(documentSiteLocale('de')).toBe('en');
    expect(documentSiteLocale('bg')).toBe('en');
    expect(documentSiteLocale(undefined)).toBe('cs');
  });

  it('defaults a company to its country language, English where none fits', () => {
    expect(countryDocumentLanguage('CZ')).toBe('cs');
    expect(countryDocumentLanguage('SK')).toBe('sk');
    expect(countryDocumentLanguage('DE')).toBe('de');
    expect(countryDocumentLanguage('at')).toBe('de');
    expect(countryDocumentLanguage('UA')).toBe('uk');
    expect(countryDocumentLanguage('SI')).toBe('sl');
    expect(countryDocumentLanguage('JP')).toBe('ja');
    expect(countryDocumentLanguage('TH')).toBe('th');
    // No Korean document language: KR is not ready (no NTS e-tax invoice transmission).
    expect(countryDocumentLanguage('KR')).toBe('en');
    // Belgium: nl, fr or de by region, which we do not know.
    expect(countryDocumentLanguage('BE')).toBe('en');
    expect(countryDocumentLanguage('SA')).toBe('en');
    expect(countryDocumentLanguage(null)).toBe('en');
  });

  it('takes the default from the pack: CH German, LU French', () => {
    expect(countryDocumentLanguage('CH')).toBe('de');
    expect(countryDocumentLanguage('LU')).toBe('fr');
    expect(countryDocumentLanguage('LI')).toBe('de');
    expect(countryDocumentLanguage('lu')).toBe('fr');
  });

  it('only sets pack defaults that a document can print, and within the required languages', () => {
    for (const [code, pack] of Object.entries(COUNTRY_PACKS)) {
      const lang = pack.invoice.language;
      if (!lang?.default) continue;
      expect(isDocumentLanguage(lang.default), code).toBe(true);
      if (lang.required?.length) expect(lang.required, code).toContain(lang.default);
      expect(countryDocumentLanguage(code)).toBe(lang.default);
    }
  });

  it('covers the invoice language every pack requires, except Arabic', () => {
    const missing: string[] = [];
    for (const [code, pack] of Object.entries(COUNTRY_PACKS)) {
      const required = pack.invoice.language?.required ?? [];
      if (required.length === 0) continue;
      if (!required.some((l) => isDocumentLanguage(l))) missing.push(`${code}:${required.join('/')}`);
      // A pack whose language we speak defaults to it (BE picks by region, so not checked here).
      else if (required.length === 1) expect(countryDocumentLanguage(code)).toBe(required[0]);
    }
    expect(missing.sort()).toEqual(['OM:ar', 'SA:ar']);
  });
});
