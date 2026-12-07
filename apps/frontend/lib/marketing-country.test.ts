// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PSD2_COUNTRIES } from '@faktur/cz-compliance';
import {
  bankVariant,
  featureDescriptionKey,
  featureTitleKey,
  homeFaqKeys,
  homeFeatureKeys,
  qrVariant,
  vatVariant
} from '@/lib/marketing-copy';
import { COUNTRY_COOKIE, cleanCountry, countryCookieString, readCountryCookie, resolveMarketingCountry } from '@/lib/marketing-country';

const SUPPORTED = ['CZ', 'SK', 'DE', 'GB'];

describe('resolveMarketingCountry', () => {
  it('takes the visitor’s own pick over the header and the locale', () => {
    assert.deepEqual(resolveMarketingCountry({ cookie: 'de', header: 'GB', localeDefault: 'CZ', supported: SUPPORTED }), {
      country: 'DE',
      source: 'cookie'
    });
  });

  it('takes the CDN country header when there is no pick', () => {
    assert.deepEqual(resolveMarketingCountry({ cookie: null, header: 'GB', localeDefault: 'CZ', supported: SUPPORTED }), {
      country: 'GB',
      source: 'header'
    });
  });

  it('falls back to the locale default with neither', () => {
    assert.deepEqual(resolveMarketingCountry({ localeDefault: 'sk', supported: SUPPORTED }), { country: 'SK', source: 'locale' });
  });

  it('skips a pick of a country that is not served, and uses the header instead', () => {
    assert.deepEqual(resolveMarketingCountry({ cookie: 'JP', header: 'DE', localeDefault: 'CZ', supported: SUPPORTED }), {
      country: 'DE',
      source: 'header'
    });
  });

  it('skips a header country that is not served (Cloudflare sends XX and T1 too)', () => {
    for (const header of ['US', 'XX', 'T1', '']) {
      assert.deepEqual(resolveMarketingCountry({ header, localeDefault: 'CZ', supported: SUPPORTED }), { country: 'CZ', source: 'locale' });
    }
  });

  it('ignores junk in the cookie', () => {
    assert.equal(resolveMarketingCountry({ cookie: 'DE; x=1', localeDefault: 'CZ', supported: SUPPORTED }).country, 'CZ');
  });
});

describe('country cookie', () => {
  it('round-trips a pick through document.cookie', () => {
    const written = countryCookieString('gb', true);
    assert.match(written, /^billanta_country=GB; Path=\/; Max-Age=31536000; SameSite=Lax; Secure$/);
    assert.equal(readCountryCookie(`NEXT_LOCALE=en; ${written.split(';')[0]}; other=1`), 'GB');
  });

  it('reads nothing from a missing or malformed cookie', () => {
    assert.equal(readCountryCookie('NEXT_LOCALE=en'), null);
    assert.equal(readCountryCookie(`${COUNTRY_COOKIE}=GBR`), null);
    assert.equal(readCountryCookie(undefined), null);
    assert.equal(cleanCountry(' sk '), 'SK');
  });

  it('refuses to write anything but a country code', () => {
    assert.throws(() => countryCookieString('x; Domain=evil', false));
  });
});

describe('QR line', () => {
  it('names the Czech and Slovak codes for CZ and SK', () => {
    assert.equal(qrVariant('CZ', null), 'cz');
    assert.equal(qrVariant('sk', null), 'sk');
  });

  it('promises EPC only for packs that print it, the Swiss QR-bill for CH / LI', () => {
    assert.equal(qrVariant('DE', ['epc']), 'epc');
    assert.equal(qrVariant('CH', ['swiss_qr']), 'swiss');
  });

  it('says nothing about QR where the pack lists a scheme the PDF does not print', () => {
    assert.equal(qrVariant('GB', ['fps']), null);
    assert.equal(qrVariant('US', undefined), null);
  });
});

describe('bank sync line', () => {
  it('mentions Fio for Czechia only', () => {
    assert.equal(bankVariant('CZ', PSD2_COUNTRIES), 'fio');
    assert.equal(bankVariant('SK', PSD2_COUNTRIES), 'psd2');
  });

  it('promises PSD2 inside its country list, the generic line elsewhere', () => {
    assert.equal(bankVariant('DE', PSD2_COUNTRIES), 'psd2');
    assert.equal(bankVariant('GB', PSD2_COUNTRIES), 'other');
    assert.equal(bankVariant('US', PSD2_COUNTRIES), 'other');
  });
});

describe('VAT line and feature list', () => {
  it('claims the XML filings for CZ / SK and the per-box figures for packs with a return summary', () => {
    assert.deepEqual(vatVariant('CZ', null), { kind: 'cz' });
    assert.deepEqual(vatVariant('SK', null), { kind: 'sk' });
    assert.deepEqual(vatVariant('GB', 'VAT100'), { kind: 'pack', form: 'VAT100' });
    assert.equal(vatVariant('DE', null), null);
  });

  it('keeps the Czech set for CZ', () => {
    const facts = { qr: 'cz', bank: 'fio', vat: { kind: 'cz' }, netIncome: true } as const;
    assert.deepEqual(homeFeatureKeys(facts), ['aiVoice', 'qr', 'bankSync', 'reminders', 'vat', 'taxEstimate']);
    assert.equal(featureDescriptionKey('bankSync', facts), 'bankSync.fio');
    assert.equal(featureDescriptionKey('reminders', facts), 'reminders.description');
  });

  it('drops what a country lacks and fills the grid with features that work everywhere', () => {
    const us = { qr: null, bank: 'other', vat: null, netIncome: false } as const;
    assert.deepEqual(homeFeatureKeys(us), ['aiVoice', 'bankSync', 'reminders', 'recurring', 'clientPortal', 'expenses']);
    assert.equal(featureDescriptionKey('bankSync', us), 'bankSync.other');
    // Without a QR code on the invoice, the reminder carries only the link.
    assert.equal(featureDescriptionKey('reminders', us), 'reminders.descriptionLink');
  });

  it('titles the pack line as return figures, not a filed return', () => {
    const gb = { qr: null, bank: 'other', vat: { kind: 'pack', form: 'VAT100' }, netIncome: false } as const;
    assert.equal(featureTitleKey('vat', gb), 'vat.titlePack');
    assert.equal(featureDescriptionKey('vat', gb), 'vat.pack');
    assert.equal(featureTitleKey('vat', { vat: { kind: 'sk' } }), 'vat.title');
  });

  it('asks about Slovakia, ISDOC and ARES only for CZ and SK', () => {
    assert.ok(homeFaqKeys('CZ').includes('ares'));
    assert.ok(homeFaqKeys('SK').includes('slovakia'));
    assert.deepEqual(homeFaqKeys('DE'), ['free', 'countries', 'voice', 'data']);
  });
});

describe('marketingCountryFacts (real country packs)', async () => {
  process.env.EXTRA_COUNTRIES = 'all';
  const { marketingCountryFacts } = await import('@/lib/marketing-facts');
  const { defaultCountry, facts } = marketingCountryFacts('de');

  it('opens a German page on Germany', () => {
    assert.equal(defaultCountry, 'DE');
  });

  it('wires each country to its own QR, bank and tax facts', () => {
    assert.deepEqual([facts.CZ!.qr, facts.CZ!.bank, facts.CZ!.vat?.kind, facts.CZ!.netIncome], ['cz', 'fio', 'cz', true]);
    assert.deepEqual([facts.SK!.qr, facts.SK!.bank, facts.SK!.vat?.kind, facts.SK!.netIncome], ['sk', 'psd2', 'sk', false]);
    assert.deepEqual([facts.DE!.qr, facts.DE!.bank, facts.DE!.vat], ['epc', 'psd2', null]);
    assert.deepEqual([facts.GB!.qr, facts.GB!.bank, facts.GB!.vat], [null, 'other', { kind: 'pack', form: 'VAT100' }]);
  });

  it('writes the sample amount in the country’s currency and number format', () => {
    assert.match(facts.CZ!.amount, /^14\s520\sKč$/);
    assert.match(facts.GB!.amount, /^£/);
    assert.match(facts.DE!.amount, /€$/);
    assert.notEqual(facts.GB!.customer, facts.DE!.customer);
    assert.match(facts.DE!.number, /^\d{4}-0004$/);
  });
});
