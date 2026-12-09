// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  FEATURE_INSTEAD,
  FEATURE_SCOPES,
  bankVariant,
  compareMarketCountry,
  countriesAnswer,
  featureDescriptionKey,
  featureTitleKey,
  featureVariant,
  homeFaqKeys,
  homeFeatureKeys,
  outsideScope,
  qrVariant,
  registryVariant,
  templateLawCountry,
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
  it('mentions Fio for Czechia and Slovakia', () => {
    assert.equal(bankVariant('CZ'), 'fio');
    assert.equal(bankVariant('sk'), 'fio');
  });

  it('never promises PSD2, not even inside the PSD2 country list', () => {
    assert.equal(bankVariant('DE'), 'other');
    assert.equal(bankVariant('AT'), 'other');
    assert.equal(bankVariant('GB'), 'other');
    assert.equal(bankVariant('US'), 'other');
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
    assert.deepEqual([facts.SK!.qr, facts.SK!.bank, facts.SK!.vat?.kind, facts.SK!.netIncome], ['sk', 'fio', 'sk', false]);
    assert.deepEqual([facts.DE!.qr, facts.DE!.bank, facts.DE!.vat], ['epc', 'other', null]);
    assert.deepEqual([facts.GB!.qr, facts.GB!.bank, facts.GB!.vat], [null, 'other', { kind: 'pack', form: 'VAT100' }]);
  });

  it('names the registers the lookup really reaches there', () => {
    // FR: VIES + its own register; DE: VIES only (Handelsregister needs no key we hold);
    // NO: own register outside the EU; US: nothing but LEI.
    assert.deepEqual([facts.FR!.registry, facts.DE!.registry, facts.NO!.registry, facts.US!.registry], ['intl', 'eu', 'national', 'lei']);
  });

  it('pairs the country’s own invoice language with English, never Czech abroad', () => {
    assert.equal(facts.CZ!.labelPair, 'Datum vystavení / Issue date');
    assert.equal(facts.SK!.labelPair, 'Dátum vystavenia / Issue date');
    assert.equal(facts.DE!.labelPair, 'Rechnungsdatum / Issue date');
    assert.equal(facts.FR!.labelPair, 'Date de facture / Issue date');
    assert.equal(facts.US!.labelPair, 'Issue date / Fecha de expedición');
    assert.equal(facts.GB!.labelPair, 'Issue date / Rechnungsdatum');
    for (const code of Object.keys(facts)) {
      if (code !== 'CZ' && code !== 'SK') assert.doesNotMatch(facts[code]!.labelPair, /Datum vystavení|Dátum vystavenia/, code);
    }
  });

  it('writes the sample amount in the country’s currency and number format', () => {
    assert.match(facts.CZ!.amount, /^14\s520\sKč$/);
    assert.match(facts.GB!.amount, /^£/);
    assert.match(facts.DE!.amount, /€$/);
    assert.notEqual(facts.GB!.customer, facts.DE!.customer);
    assert.match(facts.DE!.number, /^\d{4}-0004$/);
  });
});

describe('CZ / SK only features', () => {
  it('flags a country outside the feature’s list, case-insensitively', () => {
    assert.equal(outsideScope('de', FEATURE_SCOPES.isdoc), true);
    assert.equal(outsideScope('sk', FEATURE_SCOPES.isdoc), false);
    assert.equal(outsideScope('SK', FEATURE_SCOPES.taxEstimate), true);
    assert.equal(outsideScope('CZ', FEATURE_SCOPES.taxEstimate), false);
  });

  it('leaves a feature without a scope alone everywhere', () => {
    assert.equal(outsideScope('US', FEATURE_SCOPES.qr), false);
    assert.equal(outsideScope('US', []), false);
  });

  it('labels the templates and the comparison with the locale’s own market', () => {
    assert.deepEqual([templateLawCountry('sk'), templateLawCountry('cs'), templateLawCountry('de')], ['SK', 'CZ', 'CZ']);
    assert.deepEqual([compareMarketCountry('sk'), compareMarketCountry('en')], ['SK', 'CZ']);
  });
});

describe('featureVariant', () => {
  const epc = { qr: 'epc' as const, netIncome: false };
  const none = { qr: null, netIncome: false };

  it('keeps the Czech and Slovak copy for CZ and SK, whatever the facts say', () => {
    for (const key of ['qr', 'isdoc', 'vat', 'registry', 'bankSync', 'recurring']) {
      assert.equal(featureVariant(key, 'cz', none), 'home');
      assert.equal(featureVariant(key, 'SK', none), 'home');
    }
  });

  it('drops the CZ/SK-only features elsewhere and says where to go instead', () => {
    for (const key of ['isdoc', 'vat']) {
      assert.equal(featureVariant(key, 'IE', epc), null);
      assert.ok(FEATURE_INSTEAD[key]);
    }
  });

  it('gives the tax estimate only where the Czech sole-trader rules apply, Slovakia included', () => {
    assert.equal(featureVariant('taxEstimate', 'CZ', { qr: 'cz', netIncome: true }), 'home');
    assert.equal(featureVariant('taxEstimate', 'SK', { qr: 'sk', netIncome: false }), null);
  });

  it('describes the QR code the country really prints, or none', () => {
    assert.equal(featureVariant('qr', 'IE', epc), 'epc');
    assert.equal(featureVariant('qr', 'CH', { qr: 'swiss', netIncome: false }), 'swiss');
    assert.equal(featureVariant('qr', 'US', none), null);
  });

  it('swaps the Czech banks, registers and laws for the international copy', () => {
    assert.equal(featureVariant('bankMatching', 'IE', epc), 'intl');
    assert.equal(featureVariant('registry', 'us', none), 'intl');
    assert.equal(featureVariant('recurring', 'US', none), 'home');
  });

  it('picks the registry copy from the registers the country has', () => {
    assert.equal(registryVariant('fr', true), 'intl');
    assert.equal(registryVariant('DE', true), 'eu');
    assert.equal(registryVariant('NO', false), 'national');
    assert.equal(registryVariant('US', false), 'lei');
    assert.equal(featureVariant('registry', 'US', { ...none, registry: 'lei' }), 'lei');
    assert.equal(featureVariant('registry', 'CZ', { ...none, registry: 'lei' }), 'home');
  });

  it('has a full registry and bilingual overlay in cs, sk and en', async () => {
    const fs = await import('node:fs');
    for (const locale of ['cs', 'sk', 'en']) {
      const m = JSON.parse(fs.readFileSync(new URL(`../messages/${locale}.json`, import.meta.url), 'utf8'));
      for (const v of ['intl', 'eu', 'national', 'lei']) {
        const copy = m.featureCountry.items.registry[v];
        // A field the overlay leaves out falls back to the Czech copy (ARES, IČO), so every one is required.
        for (const field of ['name', 'title', 'description', 'lead', 'points', 'steps', 'faq']) assert.ok(copy?.[field], `${locale} registry.${v}.${field}`);
        // Only the EU variants may promise VIES.
        assert.equal(/VIES/.test(JSON.stringify(copy)), v === 'intl' || v === 'eu', `${locale} registry.${v} VIES`);
      }
      const bilingual = JSON.stringify(m.featureCountry.items.bilingual.intl);
      assert.equal(bilingual.match(/\{example\}/g)?.length, 2, `${locale} bilingual: {example} in the description and the details`);
      assert.doesNotMatch(bilingual, /Datum vystavení|Odběratel|ISDOC/);
    }
  });
});

describe('"Outside Czechia and Slovakia?" answer', () => {
  it('says no while no pack country is open', () => {
    assert.deepEqual(countriesAnswer([]), { kind: 'none' });
  });

  it('names only the open countries, XRechnung only with Germany, returns only for packs with a form', () => {
    assert.deepEqual(
      countriesAnswer([
        { code: 'AT', xrechnung: false, returnForm: null },
        { code: 'GB', xrechnung: false, returnForm: 'VAT100' }
      ]),
      { kind: 'open', countries: ['AT', 'GB'], xrechnung: false, returns: ['GB'] }
    );
    assert.equal((countriesAnswer([{ code: 'DE', xrechnung: true, returnForm: null }]) as { xrechnung: boolean }).xrechnung, true);
  });

  it('follows EXTRA_COUNTRIES at render time', async () => {
    const { homeCountriesAnswer } = await import('@/lib/marketing-facts');
    const text = { q: 'q', aNone: 'NONE', aOpen: 'OPEN {countries}.', aXrechnung: 'XR.', aReturns: 'RET {countries}.', aOnly: 'ONLY.' };
    const saved = process.env.EXTRA_COUNTRIES;
    try {
      process.env.EXTRA_COUNTRIES = '';
      assert.equal(homeCountriesAnswer('en', text), 'NONE');
      process.env.EXTRA_COUNTRIES = 'AT,GB';
      assert.equal(homeCountriesAnswer('en', text), 'OPEN Austria and United Kingdom. RET United Kingdom. ONLY.');
      // A visitor from outside Czechia and Slovakia reads the answer without the Czech and Slovak extras.
      assert.equal(homeCountriesAnswer('en', { ...text, aOpenAbroad: 'ABROAD {countries}.' }, true), 'ABROAD Austria and United Kingdom. RET United Kingdom.');
    } finally {
      process.env.EXTRA_COUNTRIES = saved;
    }
  });
});
