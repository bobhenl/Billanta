'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { BadgeCheck, Bot, Check, Lock, Download, FileQuestion, FileSpreadsheet, Landmark, Loader2, Receipt, Save, Timer, type LucideIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { InfoHint } from '@/components/info-hint';
import { toast } from '@/components/toaster';
import { BUSINESS_PRESETS, moduleCopyKey, presetForModules, TOGGLEABLE_MODULES, type ModuleSet, type ToggleableModule } from '@/lib/business-presets';
import { RegistryPicker, useCompanyRegistry } from '@/components/registry-picker';
import { Typeahead } from '@/components/typeahead';
import { fetchContactSearch } from '@/components/company-lookup';
import { hasSlowRegistryPart, registryForCountry, type RegistryPart } from '@/lib/company-lookup';
import { buttonClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';
import { partyIdLabel } from '@/lib/country-ui';
import { countryFeatures, isLegacyCountry } from '@faktur/cz-compliance';
import { forgetGuestInvoices, readGuestInvoices, type GuestInvoiceBody } from '@/lib/guest-invoices';
import type { AresPrefill } from '../invoices/new/types';
import { updateCompany, updateModules } from '../settings/actions';
import { importGuestInvoices } from './actions';

const ICONS: Record<ToggleableModule, LucideIcon> = {
  expenses: Receipt,
  bank: Landmark,
  quotes: FileQuestion,
  time: Timer,
  reports: Download,
  ai: Bot
};

type AresPatch = Record<string, string | boolean | null>;

/**
 * A few quick questions right after signup, no tour. The answers only set
 * Settings → Company / Modules, so everything stays changeable later. The
 * last one, the app the company is leaving (preset from a /switch page),
 * sends "finish" on to that app's import instead of the dashboard.
 * Invoices made as a guest on /create-invoice in this browser come along
 * (unless unticked) on finish and on skip alike.
 */
export function WelcomeSetup({
  initialModules,
  company,
  importApps,
  initialImportFrom,
  managesClients = false,
  countries,
  suggestedCountry = null
}: {
  initialModules: ModuleSet;
  /** `country` is the tax country; locked once an invoice was issued (the backend refuses a change then). */
  /** `name`: the company name typed at signup, often the person's own name for a sole trader. */
  company: { ico: string; name: string; vatPayer: boolean; country: string; countryLocked: boolean };
  /** "Where is your business registered?": the active countries first, the rest shown as coming soon. */
  countries: { code: string; active: boolean }[];
  /** The country the public site showed, for a company whose tax country is still unset. */
  suggestedCountry?: string | null;
  importApps: { key: string; name: string }[];
  initialImportFrom: string | null;
  /** Ticked "Spravuji účetnictví pro klienty" at sign-up: land on the accountant profile, not the dashboard. */
  managesClients?: boolean;
}) {
  const t = useTranslations('welcome');
  const tm = useTranslations('settings.modules');
  const tLookup = useTranslations('companyLookup');
  const tEditor = useTranslations('contacts.editor');
  const locale = useLocale();
  const router = useRouter();
  const [country, setCountry] = useState(suggestedCountry ?? company.country);
  // The accountant directory lists Czech and Slovak accountants only.
  const nextPage = managesClients && countryFeatures(country).accountantDirectory ? '/settings/accountant-profile' : '/dashboard';
  const regionName = useMemo(() => {
    const names = new Intl.DisplayNames([locale], { type: 'region' });
    return (code: string) => names.of(code) ?? code;
  }, [locale]);
  const canPick = (code: string) => !company.countryLocked && countries.some((c) => c.code === code && c.active);
  // Without an IČO the signup name goes into the register search, so a sole trader
  // sees their own entry and picks it. Only offered: nothing is saved unless picked.
  const nameSuggestion = !company.ico && company.name.trim().length >= 3;
  const [query, setQuery] = useState(company.ico || (nameSuggestion ? company.name.trim() : ''));
  const [registry, setRegistry] = useCompanyRegistry();
  const [picked, setPicked] = useState<AresPrefill | null>(null);
  const [vatPayer, setVatPayer] = useState(company.vatPayer);
  const [modules, setModules] = useState<ModuleSet>(initialModules);
  const [saving, startSave] = useTransition();
  const [importFrom, setImportFrom] = useState<string | null>(initialImportFrom); // an import source key, or null = starting fresh
  const preset = presetForModules(modules);
  const [guest, setGuest] = useState<GuestInvoiceBody[]>([]);
  const [carryGuest, setCarryGuest] = useState(true);

  // localStorage only exists in the browser. A fresh company starts from the guest's supplier block.
  useEffect(() => {
    const kept = readGuestInvoices();
    setGuest(kept);
    const last = kept.at(-1);
    if (!last || company.ico) return;
    if (last.supplier.ico) setQuery(last.supplier.ico);
    if (last.vatPayer) setVatPayer(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Runs before the company patch, so what the user picks here wins over the guest copy. */
  const carryOver = async () => {
    if (!carryGuest || guest.length === 0) return true;
    const r = await importGuestInvoices(guest);
    if (!r.ok) {
      toast({ text: `${t('guest.failed')}${r.error ? `: ${r.error}` : ''}`, tone: 'err' });
      return false;
    }
    forgetGuestInvoices();
    setGuest([]);
    toast({ text: t('guest.done', { invoices: r.data.invoices, contacts: r.data.contactsCreated }), tone: 'ok' });
    return true;
  };

  const skip = () =>
    startSave(async () => {
      await carryOver();
      router.push(nextPage);
      router.refresh();
    });

  // Name, own name (OSVČ) or IČO, in ARES, RPO, VIES or a foreign register (same search as a new invoice's customer).
  // ARES hits at once, the slow Slovak name search appended when it answers.
  const effectiveRegistry = registry === 'auto' ? registryForCountry(country) : registry;
  // IČO is a Czech and Slovak word; elsewhere the search asks for the company ID by its own name.
  const legacyPick = isLegacyCountry(country);
  const hitIdLabel = (hitCountry: string | null | undefined) =>
    partyIdLabel({ column: 'ico', partyCountry: hitCountry, tenantCountry: country, locale, generic: { ico: tEditor('companyId'), dic: tEditor('vatId') } });
  const fetchCompanies = (part: RegistryPart) => async (q: string) => {
    if (part === 'slow' && !hasSlowRegistryPart(q, effectiveRegistry)) return [];
    const { ares } = await fetchContactSearch(q, effectiveRegistry, part);
    return [{ items: ares }];
  };

  const pick = (hit: AresPrefill) => {
    setPicked(hit);
    setQuery(hit.legalName);
    if (hit.isVatPayer != null) setVatPayer(hit.isVatPayer);
    // A company found in the Slovak register is almost surely registered there.
    const found = hit.addressCountry?.toUpperCase();
    if (found && canPick(found)) setCountry(found);
  };

  const companyPatch = (hit: AresPrefill): AresPatch => ({
    legal_name: hit.legalName,
    ...(hit.ico ? { ico: hit.ico } : {}),
    ...(hit.dic ? { dic: hit.dic } : {}),
    ...(hit.addressStreet ? { address_street: hit.addressStreet } : {}),
    ...(hit.addressCity ? { address_city: hit.addressCity } : {}),
    ...(hit.addressPostalCode ? { address_postal_code: hit.addressPostalCode } : {}),
    ...(hit.addressCountry ? { address_country: hit.addressCountry } : {})
  });

  const finish = () =>
    startSave(async () => {
      await carryOver();
      const patch: AresPatch = { dic_vat_payer: vatPayer, ...(picked ? companyPatch(picked) : {}) };
      if (!picked && /^\d{8}$/.test(query.trim())) patch.ico = query.trim();
      if (country !== company.country) patch.country = country;
      const [c, m] = await Promise.all([updateCompany(patch), updateModules(modules)]);
      if (!c.ok || !m.ok) {
        const error = !c.ok ? c.error : !m.ok ? m.error : '';
        const reason = error === 'country_locked' ? t('countryLocked') : error === 'country_not_supported' ? t('countryNotSupported') : error;
        toast({ text: `${t('failed')}: ${reason || ''}`, tone: 'err' });
        return;
      }
      toast({ text: t('saved'), tone: 'ok' });
      router.push(importFrom ? `/settings/import?source=${importFrom}` : nextPage);
      router.refresh();
    });

  // The why of each question sits behind an (i), so the screen reads as three short questions.
  const step = (n: number, title: string, hint: string) => (
    <div className="flex items-start gap-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
        {n}
      </span>
      <InfoHint hint={hint} className="min-w-0 flex-1 pt-0.5" bodyClassName="text-xs">
        <h2 className="font-bold">{title}</h2>
      </InfoHint>
    </div>
  );
  const choice = (on: boolean) =>
    cn(
      'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
      on ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:text-foreground'
    );

  return (
    <div className="mx-auto max-w-2xl space-y-5 pb-10">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">{t('title')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t('subtitle')}</p>
      </header>

      {guest.length > 0 && (
        <section className="flex items-start gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
          <Save className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <h2 className="font-bold">{t('guest.title', { n: guest.length })}</h2>
            <p className="text-xs text-muted-foreground">{t('guest.hint')}</p>
            <label className="mt-2 flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" className="h-4 w-4 accent-primary" checked={carryGuest} onChange={(e) => setCarryGuest(e.target.checked)} />
              {t('guest.toggle')}
            </label>
          </div>
        </section>
      )}

      <section className="space-y-3 rounded-xl border border-border bg-card p-4">
        {step(1, t('companyTitle'), t('companyHint'))}
        <div>
          <p className="mb-1.5 text-sm font-medium">{t('countryQuestion')}</p>
          {company.countryLocked ? (
            <p className="flex items-center gap-1.5 text-sm">
              <Lock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <span className="font-semibold">{regionName(country)}</span>
              <span className="text-xs text-muted-foreground">{t('countryLocked')}</span>
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {countries.map((c) =>
                  c.active ? (
                    <button
                      key={c.code}
                      type="button"
                      aria-pressed={country === c.code}
                      onClick={() => setCountry(c.code)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
                        country === c.code ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {country === c.code && <Check className="h-4 w-4" />}
                      {regionName(c.code)}
                    </button>
                  ) : (
                    <span
                      key={c.code}
                      aria-disabled="true"
                      className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-border px-3 py-1.5 text-sm text-muted-foreground"
                    >
                      {regionName(c.code)}
                      <span className="text-[10px] font-semibold uppercase tracking-wide">{t('countrySoon')}</span>
                    </span>
                  )
                )}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{t('countryHint')}</p>
            </>
          )}
        </div>
        <div className="flex gap-2">
          <Typeahead<AresPrefill>
            className="min-w-0 flex-1"
            refreshKey={registry}
            value={query}
            onChange={(v) => {
              setQuery(v);
              setPicked(null);
            }}
            ariaLabel={t(legacyPick ? 'searchLabel' : 'searchLabelGeneric')}
            placeholder={t(legacyPick ? 'searchPlaceholder' : 'searchPlaceholderGeneric')}
            emptyHint={t(legacyPick ? 'searchEmpty' : 'searchEmptyGeneric')}
            fetchGroups={fetchCompanies('fast')}
            fetchMoreGroups={fetchCompanies('slow')}
            moreLoadingHint={tLookup('searchingSlovak')}
            getKey={(o) => `${o.addressCountry}-${o.ico || o.dic || o.regNumber || o.legalName}`}
            onPick={pick}
            initialOpen={nameSuggestion}
            renderItem={(o) => (
              <span className="flex items-center gap-2">
                <BadgeCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate font-medium">{o.legalName}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {[o.ico ? `${hitIdLabel(o.addressCountry)} ${o.ico}` : (o.dic ?? o.regNumber), o.addressCity].filter(Boolean).join(' · ')}
                </span>
              </span>
            )}
          />
          <RegistryPicker value={registry} onChange={setRegistry} country={country} />
        </div>
        {picked && (
          <p className="flex items-center gap-1.5 text-xs text-success">
            <Check className="h-3.5 w-3.5" />{' '}
            {[picked.legalName, [picked.addressStreet, picked.addressCity].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">{t('vatQuestion')}</p>
          <div className="inline-flex rounded-lg border border-border p-0.5" role="group" aria-label={t('vatQuestion')}>
            {[true, false].map((v) => (
              <button
                key={String(v)}
                type="button"
                aria-pressed={vatPayer === v}
                onClick={() => setVatPayer(v)}
                className={cn(
                  'rounded-md px-4 py-1.5 text-sm font-semibold',
                  vatPayer === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {v ? t('yes') : t('no')}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-border bg-card p-4">
        {step(2, t('businessTitle'), t('businessHint'))}
        <div className="grid gap-2 sm:grid-cols-2">
          {BUSINESS_PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              aria-pressed={preset === p.key}
              onClick={() => setModules(p.modules)}
              className={cn(
                'rounded-lg border p-3 text-left transition-colors',
                preset === p.key ? 'border-primary bg-primary/5' : 'border-border hover:bg-accent/50'
              )}
            >
              <span className="block text-sm font-semibold">{tm(moduleCopyKey(`presets.${p.key}`, 'title', country))}</span>
              <span className="block text-xs text-muted-foreground">{tm(moduleCopyKey(`presets.${p.key}`, 'description', country))}</span>
            </button>
          ))}
        </div>
        {/* The modules follow the preset; this row is only for fine-tuning it, so it shares the step. */}
        <div className="border-t border-border pt-3">
          <InfoHint hint={t('modulesHint')} className="mb-2" bodyClassName="text-xs">
            <p className="text-sm font-medium">{t('modulesTitle')}</p>
          </InfoHint>
          <div className="flex flex-wrap gap-2">
            {TOGGLEABLE_MODULES.map((m) => {
              const Icon = ICONS[m];
              const on = modules[m];
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={on}
                  title={tm(moduleCopyKey(`items.${m}`, 'description', country))}
                  onClick={() => setModules({ ...modules, [m]: !on })}
                  className={choice(on)}
                >
                  {on ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                  {tm(`items.${m}.title`)}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-border bg-card p-4">
        {step(3, t('importTitle'), t('importHint'))}
        <div className="flex flex-wrap gap-2">
          {[{ key: null, name: t('importNone') }, ...importApps, { key: 'excel', name: t('importOther') }].map((app) => (
            <button
              key={app.key ?? 'none'}
              type="button"
              aria-pressed={importFrom === app.key}
              onClick={() => setImportFrom(app.key)}
              className={choice(importFrom === app.key)}
            >
              {importFrom === app.key ? <Check className="h-4 w-4" /> : app.key === 'excel' && <FileSpreadsheet className="h-4 w-4" />}
              {app.name}
            </button>
          ))}
        </div>
      </section>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" className={cn(buttonClass.secondary, 'h-10')} disabled={saving} onClick={skip}>
          {t('skip')}
        </button>
        <button type="button" className={cn(buttonClass.primary, 'h-10')} disabled={saving} onClick={finish}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          {importFrom ? t('finishImport') : t('finish')}
        </button>
      </div>
    </div>
  );
}
