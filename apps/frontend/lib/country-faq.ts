import { rateSource, type CountryInvoiceSample, type CountryPack } from '@faktur/cz-compliance';
import { intlLocale } from '@/i18n/locales';
import { packTaxIdLabel, type Translate } from '@/lib/pack-labels';
import type { TaxForms } from '@/lib/tax-names';
import { countryInText } from '@/lib/tool-countries';

/**
 * What the "Invoicing in <country>" page prints about a country and its FAQ,
 * built in one place from the country pack, so an FAQ answer can't disagree
 * with the section it sums up. `t` is the `countryLanding` namespace,
 * `ts` `countrySample`, `taxes` the page's `taxValues` of the country.
 */
type FactsInput = { t: Translate; ts: Translate; locale: string; sample: CountryInvoiceSample; pack: CountryPack; taxes: TaxForms & { Tax: string } };

/**
 * `country` is the name as it reads inside a sentence ("Invoicing in the
 * United States"): every countryLanding string puts it after a preposition.
 * `name` is the bare name, for where it stands alone (the breadcrumb).
 */
export type CountryVars = TaxForms & { country: string; name: string; Tax: string; currency: string };

export function countryFacts({ t, ts, locale, sample, pack, taxes }: FactsInput) {
  const name = new Intl.DisplayNames([intlLocale(locale)], { type: 'region' }).of(sample.country) ?? sample.country;
  const v: CountryVars = { country: countryInText(sample.country, locale, name), name, ...taxes, currency: sample.currency };
  const currencyName = new Intl.DisplayNames([intlLocale(locale)], { type: 'currency' }).of(sample.currency) ?? sample.currency;
  const money = (x: { amount: number; currency: string }) => new Intl.NumberFormat(intlLocale(locale), { style: 'currency', currency: x.currency, maximumFractionDigits: 0 }).format(x.amount);
  const rates =
    sample.taxKind === 'none'
      ? t('noTax')
      : sample.rates.length
        ? sample.rates.map((r) => `${new Intl.NumberFormat(intlLocale(locale)).format(r)} %`).join(', ')
        : t('noNationalRate');
  const ids = pack.taxIds.map((spec) => packTaxIdLabel(ts, sample.country, spec, taxes));
  // One line per mandate, for the page's list and the FAQ answer.
  const einvoicing = sample.einvoicing.map(
    (m) =>
      t(m.from === 'in_force' ? 'einvoicingInForce' : 'einvoicingFrom', {
        scope: t(`scope.${m.scope}`),
        model: t(`model.${m.model}`),
        from: m.from === 'in_force' ? '' : new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: 'long' }).format(new Date(`${m.from}T12:00:00`))
      }) + (m.platform ? ` (${m.platform})` : '')
  );
  return { v, currencyName, money, rates, ids, einvoicing };
}

/** "Issue date" → "issue date", "A unique number" → "a unique number" inside a sentence; only cs, sk and en, where nouns are not capitalised. An acronym ("VAT rate") stays. */
function inSentence(label: string, locale: string): string {
  return ['cs', 'sk', 'en'].includes(locale) && /^\p{Lu}(?:\p{Ll}| )/u.test(label) ? label[0]!.toLowerCase() + label.slice(1) : label;
}

/**
 * Format codes of EInvoiceMandate.formats as the format is called. A code
 * missing here (or a description rather than a name, like 'pdf_qes') leaves
 * the format list out of that country's answer instead of guessing a name.
 */
const FORMAT_NAMES: Record<string, string> = {
  cii: 'UN/CEFACT CII',
  cius_pt: 'CIUS-PT',
  'e-arve': 'e-arve',
  ebill: 'eBill',
  ebinterface: 'ebInterface',
  edifact: 'EDIFACT',
  ehf: 'EHF',
  en16931: 'EN 16931',
  en16931_hr_cius: 'EN 16931 (HR CIUS)',
  eslog_2_0: 'e-SLOG 2.0',
  facturae: 'Facturae',
  facturx: 'Factur-X',
  fatturapa: 'FatturaPA',
  finvoice: 'Finvoice',
  fiskalizacija_xml: 'Fiskalizacija XML',
  ksef_fa3: 'KSeF FA(3)',
  mydata_xml: 'myDATA XML',
  nav_osa_3: 'NAV Online Számla 3.0',
  nlcius: 'NLCIUS',
  nts_etax_xml: 'NTS e-Tax XML',
  oioubl: 'OIOUBL',
  pdf_a3: 'PDF/A-3',
  peppol_bis: 'Peppol BIS Billing 3.0',
  peppol_pint_anz: 'Peppol PINT A-NZ',
  peppol_pint_sg: 'Peppol PINT SG',
  pint_ae: 'PINT AE',
  saf_t_pt: 'SAF-T (PT)',
  sii_xml: 'SII XML',
  teapps: 'TEAPPS',
  ticketbai_xml: 'TicketBAI',
  ts_236: 'TS 236',
  ubl: 'UBL',
  ubl_cius_ro: 'RO_CIUS (UBL)',
  verifactu_xml: 'VeriFactu XML',
  xrechnung: 'XRechnung',
  zatca_ubl: 'ZATCA UBL',
  zugferd: 'ZUGFeRD'
};

/**
 * The page's FAQ, generated for every country from its pack, never written
 * per country. Each question names the country, the way people ask an
 * assistant, and each answer starts with the direct answer and adds a
 * sentence or two of detail. A question whose data the pack lacks is left
 * out (no threshold: no "do I need a VAT number"; no home-currency rule or
 * rate list: no currency question). Everything here depends on the country
 * and the language only, never on the [marketCountry] variant, so every
 * variant of the URL serves the same FAQPage.
 */
export function countryFaq(input: FactsInput & { today: string }): { q: string; a: string }[] {
  const { t, ts, locale, today, sample, pack, taxes } = input;
  const { v, currencyName, money, rates, ids, einvoicing } = countryFacts(input);
  // One entry per field, with the same condition, as in CountryRules.
  const seen = new Set<string>();
  const fields = sample.requirements
    .filter((r) => !seen.has(r.field) && seen.add(r.field))
    .map((r) => inSentence(ts(`fields.${r.field}`, taxes), locale) + (r.when ? ` (${ts(`when.${r.when}`, taxes)})` : ''));
  const content = {
    q: t('faq.contentQ', v),
    a: [t('faq.contentA', { ...v, fields: fields.join(', ') }), ts(sample.gaplessNumbering ? 'gapless' : 'unique'), ts('retention', { years: sample.retentionYears })].join(' ')
  };

  // "Do I need a VAT number": only with a turnover limit to answer it, and only for VAT / GST, where one
  // nationwide limit exists (US sales tax registration is per state).
  const limit = sample.smallBusiness
    ? { amount: sample.smallBusiness.threshold, currency: sample.smallBusiness.currency }
    : sample.registrationThreshold;
  const vatIndex = pack.taxIds.findIndex((spec) => spec.kind === 'vat');
  const vatNumber =
    limit && (sample.taxKind === 'vat' || sample.taxKind === 'gst')
      ? {
          q: t('faq.vatIdQ', v),
          a: [
            t('faq.vatIdA', { ...v, amount: money(limit) }),
            vatIndex >= 0 && pack.taxIds[vatIndex]!.requiredOnInvoice ? t('faq.vatIdShowA', { id: inSentence(ids[vatIndex]!, locale) }) : null
          ]
            .filter(Boolean)
            .join(' ')
        }
      : null;

  const tax =
    sample.taxKind === 'none'
      ? { q: t('faq.noTaxQ', v), a: t('faq.noTaxA', v) }
      : {
          q: t('faq.ratesQ', v),
          a: [
            sample.rates.length ? t('faq.ratesA', { ...v, rates }) : t('faq.ratesNoNationalA', v),
            // The limit belongs to the VAT-number answer when there is one.
            !vatNumber && sample.registrationThreshold ? t('faq.registrationA', { ...v, amount: money(sample.registrationThreshold) }) : null
          ]
            .filter(Boolean)
            .join(' ')
        };

  // `ids` is pack.taxIds labelled for the page, in the same order.
  const required = pack.taxIds.flatMap((spec, i) => (spec.requiredOnInvoice ? [ids[i]!] : []));
  const optional = pack.taxIds.flatMap((spec, i) => (spec.requiredOnInvoice ? [] : [ids[i]!]));
  const numbers =
    vatNumber ??
    (pack.taxIds.length
      ? {
          q: t('faq.idsQ', v),
          a: required.length
            ? [t('faq.idsRequiredA', { ids: required.join(', ') }), optional.length ? t('faq.idsOptionalA', { ids: optional.join(', ') }) : null].filter(Boolean).join(' ')
            : t('faq.idsNoneRequiredA', { ids: optional.join(', ') })
        }
      : null);

  const rateSpec = pack.vatExchangeRate ? rateSource(pack.vatExchangeRate.source) : undefined;
  const currency =
    sample.homeCurrencyTaxRequired || rateSpec
      ? {
          q: t(rateSpec ? 'faq.currencyRateQ' : 'faq.currencyQ', v),
          a: [
            t('faq.currencyA', { ...v, currencyName, code: sample.currency }),
            sample.homeCurrencyTaxRequired ? ts('homeCurrency', { ...taxes, currency: sample.currency }) : null,
            rateSpec ? t(pack.vatExchangeRate!.list === 'before' ? 'faq.rateBeforeA' : 'faq.rateOnA', { ...v, publisher: rateSpec.publisher, short: rateSpec.short }) : null
          ]
            .filter(Boolean)
            .join(' ')
        }
      : null;

  const inForce = sample.einvoicing.filter((m) => m.from === 'in_force' || m.from <= today);
  const scopes = [...new Set(inForce.map((m) => m.scope))].map((s) => inSentence(t(`scope.${s}`), locale));
  const codes = [...new Set(pack.einvoicing.flatMap((m) => m.formats))];
  // All or nothing: a partial list would read as the complete one.
  const formats = codes.length && codes.every((c) => FORMAT_NAMES[c]) ? codes.map((c) => FORMAT_NAMES[c]!) : [];
  const einvoice = {
    q: t(formats.length ? 'faq.einvoicingFormatQ' : 'faq.einvoicingQ', v),
    a: !einvoicing.length
      ? [t('faq.no'), t('einvoicingNone', v)].join(' ')
      : [
          scopes.length ? t('faq.einvoicingYesA', { scopes: new Intl.ListFormat(intlLocale(locale), { type: 'conjunction' }).format(scopes) }) : t('faq.einvoicingNotYetA', v),
          t('faq.einvoicingA', { list: einvoicing.join('; ') }),
          formats.length ? t('faq.formatsA', { formats: formats.join(', ') }) : null
        ]
          .filter(Boolean)
          .join(' ')
  };

  return [
    content,
    tax,
    ...(numbers ? [numbers] : []),
    ...(currency ? [currency] : []),
    einvoice,
    { q: t('faq.filingQ', v), a: [t('faq.no'), t('notFiling', v), t('notSubmit', v)].join(' ') }
  ];
}
