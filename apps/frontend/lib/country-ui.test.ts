// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  bankProvidersFor,
  companyIdTerms,
  customerSearchRegistry,
  importSourcesFor,
  importTemplateCsv,
  invoiceCountryFilters,
  partyIdLabel,
  exampleDomain,
  namePlaceholderParts,
  payoutPlatformsFor,
  psd2DefaultCountry,
  referralCopyKey,
  vaultCopyKey
} from '@/lib/country-ui';
import { moduleCopyKey } from '@/lib/business-presets';
import { hasSlowRegistryPart } from '@/lib/company-lookup';

const generic = { ico: 'Company ID', dic: 'VAT ID' };
const label = (column: 'ico' | 'dic', tenantCountry: string, partyCountry?: string | null, locale = 'en') =>
  partyIdLabel({ column, tenantCountry, partyCountry, locale, generic });

describe('partyIdLabel', () => {
  it('keeps IČO / DIČ for a Czech company and its Czech customers', () => {
    assert.equal(label('ico', 'CZ', 'CZ'), 'IČO');
    assert.equal(label('dic', 'CZ', null), 'DIČ');
    assert.equal(label('ico', 'IE', 'SK'), 'IČO');
  });

  it("names a pack country's IDs the way its pack does", () => {
    assert.equal(label('ico', 'IE', 'IE'), 'CRO number');
    assert.equal(label('dic', 'IE', null), 'VAT number');
    assert.equal(label('ico', 'JP', ''), 'Corporate number');
    assert.equal(label('dic', 'JP', 'JP'), 'Invoice registration number');
  });

  it('gives a party from a country without a pack the generic label outside CZ/SK', () => {
    assert.equal(label('ico', 'JP', 'BR'), 'Company ID');
    assert.equal(label('dic', 'IE', 'BR'), 'VAT ID');
    // A Czech company keeps the labels its people read.
    assert.equal(label('ico', 'CZ', 'BR'), 'IČO');
    // A pack with no VAT column (US) falls back too.
    assert.equal(label('dic', 'IE', 'US'), 'VAT ID');
  });
});

describe('importSourcesFor', () => {
  const all = ['fakturoid', 'idoklad', 'superfaktura', 'vyfakturuj', 'kros', 'billdu', 'bitfaktura', 'faktorio', 'invoiceNinja', 'excel'] as const;
  it('offers every app to a Czech or Slovak company', () => {
    assert.deepEqual(importSourcesFor(all, 'CZ'), [...all]);
    assert.deepEqual(importSourcesFor(all, 'SK'), [...all]);
  });
  it('drops the CZ/SK-only apps elsewhere', () => {
    assert.deepEqual(importSourcesFor(all, 'IE'), ['billdu', 'invoiceNinja', 'excel']);
    assert.deepEqual(importSourcesFor(all, 'JP'), ['billdu', 'invoiceNinja', 'excel']);
  });
  it('follows Settings → Country and documents over the pack', () => {
    assert.deepEqual(importSourcesFor(all, 'IE', { czSkApps: true }), [...all]);
    assert.deepEqual(importSourcesFor(all, 'CZ', { czSkApps: false }), ['billdu', 'invoiceNinja', 'excel']);
    assert.deepEqual(importSourcesFor(all, 'IE', { czSkApps: null }), ['billdu', 'invoiceNinja', 'excel']);
  });
});

describe('importTemplateCsv', () => {
  it('is Czech for CZ and English with the home currency elsewhere', () => {
    assert.match(importTemplateCsv('CZ', 'CZK'), /^Číslo faktury;Odběratel;IČO/);
    const ie = importTemplateCsv('IE', 'EUR');
    assert.match(ie, /^Invoice number;Customer;/);
    assert.match(ie, /;EUR;Paid;/);
    assert.doesNotMatch(ie, /IČO|DPH|CZK/);
    assert.match(importTemplateCsv('JP', 'jpy'), /;JPY;Paid;/);
  });
});

describe('bankProvidersFor', () => {
  it('offers Fio only to a Czech or Slovak company', () => {
    assert.deepEqual(bankProvidersFor('CZ', true), ['psd2', 'fio', 'paypal', 'stripe']);
    assert.deepEqual(bankProvidersFor('IE', true), ['psd2', 'paypal', 'stripe']);
    assert.deepEqual(bankProvidersFor('JP', false), ['paypal', 'stripe']);
  });
});

describe('psd2DefaultCountry', () => {
  it("preselects the company's own country when its banks are listed", () => {
    assert.equal(psd2DefaultCountry(['CZ', 'SK', 'IE'], 'IE'), 'IE');
    assert.equal(psd2DefaultCountry(['CZ', 'SK', 'IE'], 'CZ'), 'CZ');
    assert.equal(psd2DefaultCountry(['CZ', 'SK'], 'JP'), 'CZ');
    assert.equal(psd2DefaultCountry([], 'JP'), 'JP');
  });
});

describe('customerSearchRegistry', () => {
  it('keeps "auto" (ARES + RPO) for a Czech company only', () => {
    assert.equal(customerSearchRegistry('auto', 'CZ'), 'auto');
    assert.equal(customerSearchRegistry('auto', 'IE'), 'IE');
    assert.equal(customerSearchRegistry('auto', 'JP'), 'JP');
    assert.equal(customerSearchRegistry('auto', 'BR'), 'WORLD');
    assert.equal(customerSearchRegistry('auto', 'GB'), 'GB');
    // A register picked by hand stays.
    assert.equal(customerSearchRegistry('CZ', 'JP'), 'CZ');
  });
});

describe('invoiceCountryFilters', () => {
  it('lists the home market, then abroad', () => {
    assert.deepEqual(invoiceCountryFilters('CZ'), ['CZ', 'SK', 'foreign']);
    assert.deepEqual(invoiceCountryFilters('IE'), ['IE', 'foreign']);
    assert.deepEqual(invoiceCountryFilters('JP'), ['JP', 'foreign']);
  });
});

describe('payoutPlatformsFor', () => {
  const all = ['herohero', 'forendors', 'tebex', 'paddle'].map((id) => ({ id }));
  const ids = (country: string) => payoutPlatformsFor(all, country).map((p) => p.id);

  it('offers Herohero and Forendors to Czech and Slovak creators only', () => {
    assert.deepEqual(ids('CZ'), ['herohero', 'forendors', 'tebex', 'paddle']);
    assert.deepEqual(ids('SK'), ['herohero', 'forendors', 'tebex', 'paddle']);
    for (const country of ['IE', 'DE', 'JP']) assert.deepEqual(ids(country), ['tebex', 'paddle']);
  });
  it('follows the company override of Czech and Slovak apps', () => {
    assert.deepEqual(payoutPlatformsFor(all, 'IE', { czSkApps: true }).map((p) => p.id), ['herohero', 'forendors', 'tebex', 'paddle']);
    assert.deepEqual(payoutPlatformsFor(all, 'CZ', { czSkApps: false }).map((p) => p.id), ['tebex', 'paddle']);
  });
});

describe('companyIdTerms', () => {
  it('keeps IČO / DIČ for CZ and SK and uses the country\'s own names elsewhere', () => {
    assert.equal(companyIdTerms('CZ', 'en', generic), null);
    assert.equal(companyIdTerms('SK', 'sk', generic), null);
    const de = companyIdTerms('DE', 'de', generic)!;
    assert.equal(de.dic, label('dic', 'DE', undefined, 'de'));
    assert.doesNotMatch(`${de.ico} ${de.dic}`, /IČO|DIČ/);
    for (const country of ['IE', 'JP']) {
      const terms = companyIdTerms(country, 'en', generic)!;
      assert.deepEqual(terms, { ico: label('ico', country), dic: label('dic', country) });
      assert.doesNotMatch(`${terms.ico} ${terms.dic}`, /IČO|DIČ/);
    }
  });
});

describe('hasSlowRegistryPart', () => {
  it('asks the Slovak register by name only in "auto", never for an EU or LEI search', () => {
    assert.equal(hasSlowRegistryPart('kofola', 'auto'), true);
    assert.equal(hasSlowRegistryPart('Murphy Holdings', 'EU'), false);
    assert.equal(hasSlowRegistryPart('Toyota', 'WORLD'), false);
  });
});

describe('exampleDomain', () => {
  it('keeps example.cz at home and uses example.com elsewhere', () => {
    assert.equal(exampleDomain('CZ'), 'example.cz');
    assert.equal(exampleDomain('SK'), 'example.cz');
    assert.equal(exampleDomain('DE'), 'example.com');
    assert.equal(exampleDomain('US'), 'example.com');
  });
});

describe('namePlaceholderParts', () => {
  it('leaves CZ / SK to their own wording', () => {
    assert.equal(namePlaceholderParts('CZ'), null);
    assert.equal(namePlaceholderParts('sk'), null);
  });
  it('uses local invented names with the local legal form', () => {
    assert.deepEqual(namePlaceholderParts('DE'), { person: 'Jonas Weber', company: 'Birkenfeld Webdesign GmbH' });
    assert.deepEqual(namePlaceholderParts('us'), { person: 'Emily Carter', company: 'Maple Ridge Studio LLC' });
    assert.ok(!/s\.r\.o\./.test(namePlaceholderParts('GB')!.company));
  });
});

const messages = Object.fromEntries(['cs', 'sk', 'en'].map((l) => [l, JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), 'utf8'))]));
const message = (lang: string, path: string): unknown => path.split('.').reduce<any>((o, p) => o?.[p], messages[lang]);

describe('vaultCopyKey', () => {
  it('keeps the ISDOC texts where ISDOC exists', () => {
    assert.equal(vaultCopyKey('attachOnce', 'CZ'), 'attachOnce');
    assert.equal(vaultCopyKey('loses', 'sk'), 'loses');
  });
  it('reads the generic text elsewhere', () => {
    assert.equal(vaultCopyKey('attachOnce', 'DE'), 'attachOnceGeneric');
    assert.equal(vaultCopyKey('texts.loses', 'US'), 'texts.losesGeneric');
  });
  it('has a generic twin without ISDOC, Pohoda or ARES in every language', () => {
    const keys = [
      'seal.loses', 'editor.sealOnHint', 'actions.sendHint', 'actions.passFilesWaiting', 'actions.attachOnce', 'actions.attachOnceHint',
      'sealContacts.loses', 'sealAmounts.loses', 'categories.texts.loses', 'categories.texts.changes', 'categories.contacts.loses', 'categories.amounts.changes'
    ];
    for (const lang of ['cs', 'sk', 'en']) {
      for (const key of keys) {
        const generic = message(lang, `vault.${vaultCopyKey(key, 'DE')}`);
        assert.ok(generic, `${lang} vault.${key}Generic`);
        assert.doesNotMatch(JSON.stringify(generic), /ISDOC|Pohoda|Money|ARES|ČSSZ|paušál|flat-rate/, `${lang} ${key}`);
        assert.equal(Array.isArray(generic), Array.isArray(message(lang, `vault.${key}`)), `${lang} ${key} shape`);
      }
    }
  });
});

describe('referralCopyKey', () => {
  it('keeps "1 credit = 1 Kč" for CZ / SK and swaps it elsewhere', () => {
    assert.equal(referralCopyKey('link.body', 'CZ'), 'link.body');
    assert.equal(referralCopyKey('body', 'SK'), 'body');
    assert.equal(referralCopyKey('link.body', 'DE'), 'link.bodyGeneric');
    for (const lang of ['cs', 'sk', 'en']) {
      for (const key of ['link.body', 'nudge.body']) {
        const generic = message(lang, `referrals.${key}Generic`);
        assert.equal(typeof generic, 'string', `${lang} ${key}`);
        assert.doesNotMatch(generic as string, /Kč|CZK|korun/, `${lang} ${key}`);
      }
    }
  });
});

describe('moduleCopyKey', () => {
  it('keeps every Czech / Slovak text', () => {
    assert.equal(moduleCopyKey('presets.flatTax', 'title', 'CZ'), 'presets.flatTax.title');
    assert.equal(moduleCopyKey('items.reports', 'description', 'SK'), 'items.reports.description');
  });
  it('swaps paušalista, živnostník and Pohoda / Money S3 elsewhere', () => {
    assert.equal(moduleCopyKey('presets.flatTax', 'title', 'DE'), 'presets.flatTax.titleGeneric');
    assert.equal(moduleCopyKey('presets.tradesman', 'title', 'DE'), 'presets.tradesman.titleGeneric');
    assert.equal(moduleCopyKey('presets.withAccountant', 'description', 'US'), 'presets.withAccountant.descriptionGeneric');
    assert.equal(moduleCopyKey('items.reports', 'description', 'AU'), 'items.reports.descriptionGeneric');
  });
  it('leaves neutral texts alone', () => {
    assert.equal(moduleCopyKey('presets.flatTax', 'description', 'DE'), 'presets.flatTax.description');
    assert.equal(moduleCopyKey('items.bank', 'description', 'DE'), 'items.bank.description');
  });
});
