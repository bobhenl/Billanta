'use client';

import { AddressInput } from '@/components/address-input';
import { useMemo, useState, useTransition } from 'react';
import { Building2, CreditCard, FileText, Globe2, Landmark, Lightbulb, Loader2, Lock, MapPin, Percent, Phone, Save, Search, Stamp } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { CompanyLookup, fetchContactSearch } from '@/components/company-lookup';
import { InfoHint } from '@/components/info-hint';
import { RegistryPicker, type CompanyRegistry } from '@/components/registry-picker';
import { VatStatusBadge } from '@/components/vat-status-badge';
import { hitFromPrefill, registryForCountry, suggestedVatStatus, type CompanyHit, type RegistryPart, type VatPayerCheck } from '@/lib/company-lookup';
import { lookupCompanyById } from '@/lib/company-lookup-actions';
import { buttonClass, inputClass } from '@/components/modal';
import { toast } from '@/components/toaster';
import { cn } from '@/lib/utils';
import { countryFeatures, hasSwissQrBill, homeCurrencyForCountry, indirectTaxName, isEuCountry, isLegacyCountry, isLegalEntityName, localized, packHolidayRegions, taxIdFields, type VatStatus } from '@faktur/cz-compliance';
import { taxCountryOf } from '@/lib/tax-country';
import type { BankAccount, TenantSettings } from '@/lib/tenant';
import { vatStatusOf } from '@/lib/vat-status';
const VAT_STATUS_OPTIONS: VatStatus[] = ['payer', 'identified', 'non_payer'];
import { BankAccounts } from './bank-accounts';
import { BankCodeOptions } from '@/components/bank-code-options';
import { editAccount } from '@/lib/bank-account-input';
import { FILING_OFFICE_FIELDS, FilingOffices, NUMERIC_FILING_FIELDS } from './filing-offices';
import { LogoUpload } from './logo-upload';
import { advancesPayload, rowsFromAdvances, rowsKey, TaxAdvancesEditor, type AdvanceRow, type RegimeAnswers } from './tax-advances-editor';
import { updateCompany } from '../actions';

/** Form fields that split and fill each other (see `editAccount`). */
const ACCOUNT_FIELDS = { bankAccountNumber: 'number', bankAccountBankCode: 'code', bankAccountIban: 'iban' } as const;

/** Form field → backend snake_case key; every value is edited as a string, except the flags below. */
const FIELDS = {
  companyName: 'company_name',
  legalName: 'legal_name',
  ico: 'ico',
  dic: 'dic',
  addressStreet: 'address_street',
  addressCity: 'address_city',
  addressPostalCode: 'address_postal_code',
  addressCountry: 'address_country',
  holidayRegion: 'holiday_region',
  email: 'email',
  phone: 'phone',
  website: 'website',
  registryNote: 'registry_note',
  dataBoxId: 'data_box_id',
  bankAccountNumber: 'bank_account_number',
  bankAccountBankCode: 'bank_account_bank_code',
  bankAccountIban: 'bank_account_iban',
  bankAccountSwift: 'bank_account_swift',
  ...FILING_OFFICE_FIELDS
} as const;
type Field = keyof typeof FIELDS;
type Values = Record<Field, string> & { vatStatus: VatStatus } & RegimeAnswers;

const REQUIRED: Field[] = ['companyName', 'legalName', 'addressCountry'];

function toValues(t: TenantSettings): Values {
  const v = {} as Values;
  for (const key of Object.keys(FIELDS) as Field[]) v[key] = t[key] == null ? '' : String(t[key]);
  v.vatStatus = vatStatusOf(t);
  v.flatTax = t.flatTaxRegime == null ? '' : t.flatTaxRegime ? 'yes' : 'no';
  v.activity = t.activityKind ?? '';
  v.secondaryFrom = t.secondaryActivityFrom ?? '';
  v.secondaryTo = t.secondaryActivityTo ?? '';
  return v;
}

export function CompanyForm({
  tenant,
  accounts,
  readOnly,
  trialHintDays = null
}: {
  tenant: TenantSettings;
  accounts: BankAccount[];
  readOnly: boolean;
  /** Set while filling in the IČO would start the welcome trial. */
  trialHintDays?: number | null;
}) {
  const t = useTranslations('settings.company');
  const locale = useLocale();
  const router = useRouter();
  const initial = useMemo(() => toValues(tenant), [tenant]);
  const [values, setValues] = useState<Values>(initial);
  // A pack country (DE, PL…) names and checks its IDs its own way and has none of the CZ/SK-only tools.
  const taxCountry = taxCountryOf(tenant);
  const pack = !isLegacyCountry(taxCountry);
  const features = countryFeatures(taxCountry);
  // Outside the EU there is no identified person and the tax is not always VAT (GST in AU, sales tax in
  // the US), so the status reads as a plain registration for that tax. HK has none to register for.
  const nonEuPack = pack && !isEuCountry(taxCountry);
  const packTax = nonEuPack ? indirectTaxName(taxCountry, locale) : null;
  const vatStatusOptions = nonEuPack
    ? VAT_STATUS_OPTIONS.filter((s) => s !== 'identified' || values.vatStatus === 'identified')
    : VAT_STATUS_OPTIONS;
  const statusText = (s: VatStatus, hint = false) => {
    const suffix = hint ? 'Hint' : '';
    return packTax && s !== 'identified' ? t(`vatStatus.pack.${s}${suffix}`, { tax: packTax }) : t(`vatStatus.${s}${suffix}`);
  };
  const vatStatusTitle = packTax ? t('vatStatus.pack.title', { tax: packTax }) : t('vatStatus.title');
  const idFields = useMemo(() => taxIdFields(taxCountry), [taxCountry]);
  // Only packs that declare holiday regions (DE Länder, CH cantons) get the picker.
  const holidayRegions = packHolidayRegions(taxCountry);
  const idField = (column: 'ico' | 'dic') => idFields.find((f) => f.column === column);
  const extraIdFields = idFields.filter((f) => f.column === 'tax_ids');
  const initialTaxIds = useMemo(() => ({ ...(tenant.taxIds ?? {}) }), [tenant]);
  const [taxIds, setTaxIds] = useState<Record<string, string>>(initialTaxIds);
  const taxIdsDirty = extraIdFields.some((f) => (taxIds[f.key] ?? '') !== (initialTaxIds[f.key] ?? ''));
  const idLabel = (column: 'ico' | 'dic') => {
    const field = idField(column);
    return field ? localized(field.label, locale) : t(column);
  };
  const initialAdvances = useMemo(() => rowsFromAdvances(tenant.taxAdvances), [tenant]);
  const [advanceRows, setAdvanceRows] = useState<AdvanceRow[]>(initialAdvances);
  const advancesDirty = rowsKey(advanceRows) !== rowsKey(initialAdvances);
  const [saving, startSave] = useTransition();
  const [loadingAres, setLoadingAres] = useState(false);
  const [search, setSearch] = useState('');
  const [vatCheck, setVatCheck] = useState<VatPayerCheck | null>(null);
  const suggestion = suggestedVatStatus(vatCheck, values.vatStatus);

  const set = (key: Field, value: string) =>
    setValues((v) => {
      const accountField = ACCOUNT_FIELDS[key as keyof typeof ACCOUNT_FIELDS];
      if (!accountField) return { ...v, [key]: value };
      const a = editAccount(
        { number: v.bankAccountNumber, code: v.bankAccountBankCode, iban: v.bankAccountIban, swift: v.bankAccountSwift },
        accountField,
        value,
      );
      return { ...v, bankAccountNumber: a.number, bankAccountBankCode: a.code, bankAccountIban: a.iban, bankAccountSwift: a.swift };
    });
  const dirty = (Object.keys(values) as (keyof Values)[]).filter((k) => values[k] !== initial[k]);
  const dirtyCount = dirty.length + (advancesDirty ? 1 : 0) + (taxIdsDirty ? 1 : 0);

  // Not the remembered pick of the customer search: "auto" here follows the company's own country.
  const [registry, setRegistry] = useState<CompanyRegistry>('auto');
  const effectiveRegistry = registry === 'auto' ? registryForCountry(values.addressCountry) : registry;
  const fetchHits = async (q: string, part: RegistryPart) =>
    (await fetchContactSearch(q, effectiveRegistry, part)).ares.slice(0, 8).map(hitFromPrefill);

  // Fills the identity and address only. "Vztah k DPH" is never switched here: the VAT check below suggests it.
  // Another company replaces everything, also with blanks (RPO has no DIČ, and the old one would be wrong);
  // reloading the saved IČO keeps what the register leaves out and a trade name the owner chose.
  // Compared with the saved IČO, since "Načíst z registru" runs after the new number was typed in.
  const fill = (d: CompanyHit) =>
    setValues((v) => {
      const other = (d.ico ?? '') !== initial.ico.trim();
      const keep = (hit: string | null, old: string) => hit ?? (other ? '' : old);
      return {
        ...v,
        ico: keep(d.ico, v.ico),
        legalName: d.name || v.legalName,
        companyName: other || !v.companyName ? d.name : v.companyName,
        dic: keep(d.dic, v.dic),
        addressStreet: keep(d.street, v.addressStreet),
        addressCity: keep(d.city, v.addressCity),
        addressPostalCode: keep(d.postalCode, v.addressPostalCode),
        addressCountry: d.country || v.addressCountry
      };
    });

  const loadAres = async () => {
    setLoadingAres(true);
    const result = await lookupCompanyById(values.ico.trim(), values.addressCountry);
    setLoadingAres(false);
    if (!result.ok) {
      toast({ text: result.error === 'not_found' ? t('aresNotFound') : t('aresFailed'), tone: 'err' });
      return;
    }
    fill(result.data);
    toast({ text: t(pack ? 'registryLoaded' : 'aresLoaded'), tone: 'ok' });
  };

  const save = () => {
    const patch: Parameters<typeof updateCompany>[0] = {};
    for (const key of dirty) {
      if (key === 'vatStatus') {
        patch.vat_status = values.vatStatus;
        continue;
      }
      if (key === 'flatTax') {
        patch.flat_tax_regime = values.flatTax === '' ? null : values.flatTax === 'yes';
        continue;
      }
      if (key === 'activity') {
        patch.activity_kind = values.activity || null;
        continue;
      }
      if (key === 'secondaryFrom' || key === 'secondaryTo') {
        patch[key === 'secondaryFrom' ? 'secondary_activity_from' : 'secondary_activity_to'] = values[key] || null;
        continue;
      }
      const raw = values[key].trim();
      if (key === 'dic' || key === 'bankAccountIban' || key === 'bankAccountSwift') patch[FIELDS[key]] = raw ? raw.toUpperCase() : null;
      else if (NUMERIC_FILING_FIELDS.has(key)) patch[FIELDS[key]] = raw ? Number(raw) : null;
      else if (key === 'dataBoxId') patch[FIELDS[key]] = raw ? raw.toLowerCase() : null;
      else patch[FIELDS[key]] = raw || (REQUIRED.includes(key) ? raw : null);
    }
    if (values.secondaryFrom && values.secondaryTo && values.secondaryFrom > values.secondaryTo) {
      toast({ text: t('advances.errors.secondary_activity_period_invalid'), tone: 'err' });
      document.getElementById('zalohy')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    // The backend replaces the whole list, so send every period whenever one changed.
    if (advancesDirty) {
      const advances = advancesPayload(advanceRows);
      if (!advances.ok) {
        toast({ text: t(`advances.errors.${advances.error}`), tone: 'err' });
        document.getElementById('zalohy')?.scrollIntoView({ behavior: 'smooth' });
        return;
      }
      patch.tax_advances = advances.value;
    }
    if (pack) {
      // The backend checks the same rules; asking here names the field instead of a code.
      const bad = idFields.find((f) => {
        const value = (f.column === 'tax_ids' ? (taxIds[f.key] ?? '') : values[f.column]).trim();
        return value && !f.validate(f.normalize(value));
      });
      if (bad) {
        toast({ text: t('taxIdInvalid', { label: localized(bad.label, locale) }), tone: 'err' });
        return;
      }
      if (taxIdsDirty) patch.tax_ids = Object.fromEntries(Object.entries(taxIds).map(([k, v]) => [k, v.trim()]));
    }
    startSave(async () => {
      const result = await updateCompany(patch);
      toast(result.ok ? { text: t('saved'), tone: 'ok' } : { text: `${t('saveFailed')}: ${result.error}`, tone: 'err' });
      if (result.ok) router.refresh();
    });
  };

  const input = (key: Field, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input className={inputClass} value={values[key]} disabled={readOnly} onChange={(e) => set(key, e.target.value)} {...extra} />
  );
  const field = (key: Field, label: string, extra?: React.InputHTMLAttributes<HTMLInputElement>, className = '', hint?: string) => {
    const caption = (
      <span className="font-medium">
        {label}
        {REQUIRED.includes(key) && <span className="text-destructive"> *</span>}
      </span>
    );
    // With a hint the (i) button sits next to the caption, so the caption can't be a <label> around the input.
    if (hint) {
      return (
        <div className={`block text-sm ${className}`}>
          <InfoHint hint={hint} className="mb-1">
            {caption}
          </InfoHint>
          {input(key, { ...extra, 'aria-label': label })}
        </div>
      );
    }
    return (
      <label className={`block text-sm ${className}`}>
        <span className="mb-1 block">{caption}</span>
        {input(key, extra)}
      </label>
    );
  };

  return (
    <form
      className="mt-5 space-y-4 pb-20"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Section icon={Building2} title={t('sections.identity')} hint={t(pack ? 'sections.identityHintGeneric' : 'sections.identityHint')}>
        <LogoUpload hasLogo={tenant.hasLogo} readOnly={readOnly} />
        <div className="grid gap-3 sm:grid-cols-2">
          {!readOnly && (
            <div className="block text-sm sm:col-span-2">
              <span className="mb-1 block font-medium">{t('registrySearch')}</span>
              {/* One box for name and IČO: the backend tells them apart, and an IČO typed here is found as you type, without the button below. */}
              <div className="flex gap-2">
                <CompanyLookup
                  className="min-w-0 flex-1"
                  value={search}
                  onChange={setSearch}
                  onPick={(hit) => {
                    fill(hit);
                    setSearch('');
                    toast({ text: t(pack ? 'registryLoaded' : 'aresLoaded'), tone: 'ok' });
                  }}
                  fetchHits={fetchHits}
                  registry={effectiveRegistry}
                  placeholder={t('registrySearchPlaceholder')}
                />
                <RegistryPicker value={registry} onChange={setRegistry} country={values.addressCountry} />
              </div>
            </div>
          )}
          {(!pack || idField('ico') || values.ico) && (
          <label className="block text-sm">
            <span className="mb-1 block font-medium">{idLabel('ico')}</span>
            <div className="flex gap-2">
              {pack
                ? input('ico', { maxLength: 20, placeholder: idField('ico')?.example, className: cn(inputClass, 'min-w-0 flex-1') })
                : input('ico', { inputMode: 'numeric', pattern: '\\d{8}', maxLength: 8, placeholder: '12345678', className: cn(inputClass, 'min-w-0 flex-1') })}
              {/* Icon only: with its label the button wrapped under the field on a phone. */}
              {!readOnly && features.registryLookup && (
                <button
                  type="button"
                  className={cn(buttonClass.secondary, 'h-10 w-10 shrink-0 px-0')}
                  disabled={!/^\d{8}$/.test(values.ico) || loadingAres}
                  onClick={loadAres}
                  title={t('loadRegistry')}
                  aria-label={t('loadRegistry')}
                >
                  {loadingAres ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                </button>
              )}
            </div>
            {trialHintDays != null && !readOnly && !pack && (
              <span className="mt-1 block text-xs text-muted-foreground">{t('icoTrialHint', { days: trialHintDays })}</span>
            )}
          </label>
          )}
          <div className="block text-sm">
            <InfoHint hint={t('dicKeepHint')} className="mb-1" rowClassName="flex-wrap gap-x-2">
              <span className="font-medium">{idLabel('dic')}</span>
              <VatStatusBadge dic={values.dic} onResult={setVatCheck} />
            </InfoHint>
            {pack
              ? input('dic', { placeholder: idField('dic')?.example, maxLength: 20, 'aria-label': idLabel('dic') })
              : input('dic', { placeholder: 'CZ12345678', maxLength: 12, 'aria-label': t('dic') })}
          </div>
          {extraIdFields.map((f) => (
            <label key={f.key} className="block text-sm">
              <span className="mb-1 block font-medium">{localized(f.label, locale)}</span>
              <input
                className={inputClass}
                value={taxIds[f.key] ?? ''}
                disabled={readOnly}
                maxLength={40}
                placeholder={f.example}
                onChange={(e) => setTaxIds((ids) => ({ ...ids, [f.key]: e.target.value }))}
              />
            </label>
          ))}
          {field('companyName', t('companyName'), { required: true, maxLength: 200 }, '', t('companyNameHint'))}
          {field('legalName', t('legalName'), { required: true, maxLength: 200 }, '', t('legalNameHint'))}
        </div>
        <TaxCountry tenant={tenant} readOnly={readOnly} />
      </Section>

      <Section icon={MapPin} title={t('sections.address')}>
        <div className="grid gap-3 sm:grid-cols-6">
          <label className="block text-sm sm:col-span-6">
            <span className="mb-1 block font-medium">{t('street')}</span>
            <AddressInput
              className={inputClass}
              value={values.addressStreet}
              country={values.addressCountry}
              disabled={readOnly}
              maxLength={200}
              onChange={(street) => set('addressStreet', street)}
              onPick={(a) => setValues((v) => ({ ...v, addressStreet: a.street, addressCity: a.city, addressPostalCode: a.postalCode }))}
            />
          </label>
          {field('addressCity', t('city'), { maxLength: 100 }, 'sm:col-span-3')}
          {field('addressPostalCode', t('postalCode'), { maxLength: 10 }, 'sm:col-span-2')}
          {field('addressCountry', t('country'), { required: true, minLength: 2, maxLength: 2 }, 'sm:col-span-1', t('countryHint'))}
          {holidayRegions.length > 0 && (
            <div className="block text-sm sm:col-span-3">
              <InfoHint hint={t('holidayRegionHint')} className="mb-1">
                <span className="font-medium">{t('holidayRegion')}</span>
              </InfoHint>
              <select
                className={inputClass}
                aria-label={t('holidayRegion')}
                value={values.holidayRegion}
                disabled={readOnly}
                onChange={(e) => set('holidayRegion', e.target.value)}
              >
                <option value="">{t('holidayRegionNational')}</option>
                {holidayRegions.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </Section>

      {taxCountryOf(tenant) === 'CZ' && (
        <Section icon={Stamp} title={t('filingOffices.title')} hint={t('filingOffices.hint')}>
          <FilingOffices values={values} onChange={(patch) => setValues((v) => ({ ...v, ...patch }))} naturalPerson={!isLegalEntityName(values.legalName)} readOnly={readOnly} />
        </Section>
      )}

      <Section icon={Percent} title={vatStatusTitle}>
        {nonEuPack && !packTax ? (
          <p className="text-sm text-muted-foreground">{t('vatStatus.pack.none')}</p>
        ) : (
        <fieldset className="text-sm">
          <legend className="sr-only">{vatStatusTitle}</legend>
          <div className={cn('grid gap-2', vatStatusOptions.length === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3')}>
            {vatStatusOptions.map((s) => (
              <label
                key={s}
                className={`flex cursor-pointer gap-2 rounded-lg border p-3 ${values.vatStatus === s ? 'border-primary bg-primary/5' : 'border-border'}`}
              >
                <input
                  type="radio"
                  name="vatStatus"
                  className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                  checked={values.vatStatus === s}
                  disabled={readOnly}
                  onChange={() => setValues((v) => ({ ...v, vatStatus: s }))}
                />
                <span>
                  <span className="block font-medium">{statusText(s)}</span>
                  <span className="block text-xs text-muted-foreground">{statusText(s, true)}</span>
                </span>
              </label>
            ))}
          </div>
          {!nonEuPack && values.dic.trim() && values.vatStatus === 'non_payer' && (
            <p className="mt-2 text-xs text-muted-foreground">{t('vatStatus.dicHint')}</p>
          )}
          {suggestion && !readOnly && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs">
              <Lightbulb className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                {t(`vatStatus.suggest.${suggestion}`, { source: vatCheck?.source === 'VIES' ? 'VIES' : t('vatStatus.suggest.registry') })}
              </span>
              <button type="button" className={buttonClass.secondary} onClick={() => setValues((v) => ({ ...v, vatStatus: suggestion }))}>
                {t('vatStatus.suggest.apply', { status: t(`vatStatus.${suggestion}`) })}
              </button>
            </div>
          )}
        </fieldset>
        )}
      </Section>

      {!isLegalEntityName(values.legalName) && features.selfEmployedTaxTools && (
        <section id="zalohy" className="scroll-mt-24">
          <Section icon={Landmark} title={t('advances.title')} hint={t('advances.hint')}>
            <TaxAdvancesEditor
              rows={advanceRows}
              onChange={setAdvanceRows}
              country={taxCountry}
              readOnly={readOnly}
              answers={{ flatTax: values.flatTax, activity: values.activity, secondaryFrom: values.secondaryFrom, secondaryTo: values.secondaryTo }}
              onAnswers={(patch) => setValues((v) => ({ ...v, ...patch }))}
            />
          </Section>
        </section>
      )}

      <Section icon={Phone} title={t('sections.contact')} hint={t('sections.contactHint')}>
        <div className="grid gap-3 sm:grid-cols-2">
          {field('email', t('email'), { type: 'email', maxLength: 320 })}
          {field('phone', t('phone'), { type: 'tel', maxLength: 32 })}
          {field('website', t('website'), { maxLength: 200, placeholder: 'https://' })}
          {field('registryNote', t('registryNote'), { maxLength: 500, placeholder: t('registryNotePlaceholder') }, '', t('registryNoteHint'))}
          {features.dataBox && field('dataBoxId', t('dataBoxId'), { maxLength: 7, pattern: '[A-Za-z0-9]{7}', autoComplete: 'off' }, '', t('dataBoxIdHint'))}
        </div>
      </Section>

      <Section id="bank" icon={CreditCard} title={t('sections.bank')} hint={t('sections.bankHint')}>
        <div className="grid gap-3 sm:grid-cols-4">
          {/* Account number and bank code are the Czech / Slovak domestic form; a pack country pays by IBAN. */}
          {!pack && (
            <>
              {field('bankAccountNumber', t('accountNumber'), { placeholder: '123456789', maxLength: 17 }, 'sm:col-span-3')}
              {field('bankAccountBankCode', t('bankCode'), { placeholder: '0100', maxLength: 4, inputMode: 'numeric', list: 'company-bank-codes' }, 'sm:col-span-1')}
              <BankCodeOptions id="company-bank-codes" />
            </>
          )}
          {field('bankAccountIban', 'IBAN', { placeholder: pack ? undefined : 'CZ65 0800 0000 1920 0014 5399', maxLength: 42 }, 'sm:col-span-3', t(hasSwissQrBill(taxCountry) ? 'ibanHintSwissQr' : pack ? 'ibanHintPack' : 'ibanHint'))}
          {field('bankAccountSwift', 'SWIFT / BIC', { maxLength: 11 }, 'sm:col-span-1')}
        </div>
        <BankAccounts accounts={accounts} readOnly={readOnly} domestic={!pack} homeCurrency={tenant.homeCurrency ?? homeCurrencyForCountry(taxCountry)} />
      </Section>

      {/* Invoice defaults (language, due days, payment, notes, customer, items…) live together in Settings → Faktury. */}
      {/* A pointer, not a section: a whole card for one link made the form look longer than it is. */}
      <p className="flex flex-wrap items-center gap-x-1 px-1 text-sm text-muted-foreground">
        <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
        {t('defaultsMoved')}
        <Link href="/settings/invoices#defaults" className="font-semibold text-foreground underline underline-offset-2">
          {t('defaultsLink')}
        </Link>
      </p>

      {!readOnly && (
        <div className="sticky bottom-20 z-10 flex items-center justify-end gap-3 rounded-xl border border-border bg-card/95 p-3 shadow-lg backdrop-blur md:bottom-4">
          <span className="mr-auto text-sm text-muted-foreground">{dirtyCount > 0 ? t('unsaved', { count: dirtyCount }) : t('noChanges')}</span>
          {dirtyCount > 0 && (
            <button type="button" className={buttonClass.secondary} onClick={() => {
              setValues(initial);
              setAdvanceRows(initialAdvances);
              setTaxIds(initialTaxIds);
            }}>
              {t('discard')}
            </button>
          )}
          <button type="submit" className={buttonClass.primary} disabled={saving || dirtyCount === 0}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {t('save')}
          </button>
        </div>
      )}
    </form>
  );
}

/** `id` is a link target (the dashboard's "První kroky" link straight to the bank account). */
function Section({ id, icon: Icon, title, hint, children }: { id?: string; icon: typeof Building2; title: string; hint?: string; children: React.ReactNode }) {
  const heading = (
    <h2 className="flex items-center gap-2 font-bold">
      <Icon className="h-4 w-4 text-primary" />
      {title}
    </h2>
  );
  return (
    <section id={id} className="scroll-mt-24 rounded-xl border border-border bg-card p-4 sm:p-5">
      {/* The section explanation hides behind (i) so the form stays one screen shorter. */}
      {hint ? <InfoHint hint={hint}>{heading}</InfoHint> : heading}
      <div className="mt-3">{children}</div>
    </section>
  );
}

/**
 * The tax country, read-only here: it is picked in the welcome setup and
 * fixed by the first issued invoice, while the address below stays free.
 */
function TaxCountry({ tenant, readOnly }: { tenant: TenantSettings; readOnly: boolean }) {
  const t = useTranslations('settings.company');
  const locale = useLocale();
  const code = taxCountryOf(tenant);
  const name = new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
  const currency = tenant.homeCurrency ?? homeCurrencyForCountry(code);
  return (
    <div className="mt-3 rounded-lg border border-border p-3 text-sm">
      <p className="flex flex-wrap items-center gap-2">
        {tenant.countryLocked ? <Lock className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> : <Globe2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
        <span className="font-medium">{t('taxCountry')}:</span>
        <span>{t('taxCountryValue', { country: name, currency })}</span>
        {!tenant.countryLocked && !readOnly && (
          <Link href="/welcome" className="text-xs font-semibold text-primary hover:underline">
            {t('taxCountryChange')}
          </Link>
        )}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{tenant.countryLocked ? t('taxCountryLocked') : t('taxCountryHint')}</p>
    </div>
  );
}
