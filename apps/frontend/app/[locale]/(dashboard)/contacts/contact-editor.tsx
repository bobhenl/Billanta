'use client';

import { AddressInput } from '@/components/address-input';
import { DraftNotice } from '@/components/draft-notice';
import { useDashboardDraft } from '@/lib/use-persisted-draft';
import { RegistryPicker, useCompanyRegistry } from '@/components/registry-picker';
import { Typeahead, type TypeaheadGroup } from '@/components/typeahead';
import { type FormEvent, useEffect, useState, useTransition } from 'react';
import { BadgeCheck, Building2, ChevronDown, Loader2, LockKeyhole, RefreshCw, User } from 'lucide-react';
import { buyerHasLeitwegId, isLegacyCountry, isSealed, isValidLeitwegId, normalizeLeitwegId, taxIdFields, taxIdLabel, validatePeppolParticipantId } from '@faktur/cz-compliance';
import { useVault } from '@/components/vault/vault-provider';
import { contactIsSealed, contactsConfidential, openContact, sealContact, sealsContacts } from '@/lib/vault/contacts';
import { useLocale, useTranslations } from 'next-intl';
import { useActionError } from '@/lib/use-action-error';
import { partyIdLabel } from '@/lib/country-ui';
import { InfoHint } from '@/components/info-hint';
import { VatStatusBadge } from '@/components/vat-status-badge';
import { lookupCompanyById } from '@/lib/company-lookup-actions';
import { hasSlowRegistryPart, registryForCountry, suggestedVatStatus, type RegistryPart, type VatPayerCheck } from '@/lib/company-lookup';
import { fetchContactSearch } from '@/components/company-lookup';
import { buttonClass, inputClass, Modal } from '@/components/modal';
import { cn } from '@/lib/utils';
import { toast } from '@/components/toaster';
import { useOffline } from '@/components/offline-sync';
import { queueOffline } from '@/lib/offline-outbox';
import type { AresPrefill, Contact } from '../invoices/new/types';
import { CONTACT_COLORS, CONTACT_COLOR_DOT } from '@/lib/contact-colors';
import { createContact, updateContact, type ContactInput } from './actions';
import { Link } from '@/i18n/navigation';

/** Refusals of the encrypted-contact checks (backend vault/sealed-contacts.ts), with their own text. */
const VAULT_CODES = ['contact_plaintext', 'contact_partly_sealed', 'contact_sealed', 'vault_category_off', 'plan_required'];

const EMPTY: ContactInput = {
  legalName: '',
  ico: '',
  dic: '',
  email: '',
  phone: '',
  contactPerson: '',
  addressStreet: '',
  addressCity: '',
  addressPostalCode: '',
  addressCountry: 'CZ',
  isVatPayer: null,
  isPerson: false
};

type EInvoiceIds = NonNullable<ContactInput['taxIds']>;

const pickEinvoiceIds = (ids: Record<string, string> | null | undefined): EInvoiceIds => ({
  tax: ids?.tax ?? '',
  sdi: ids?.sdi ?? '',
  pec: ids?.pec ?? '',
  peppol: ids?.peppol ?? '',
  leitweg: ids?.leitweg ?? '',
  branch: ids?.branch ?? ''
});

// The stored tax_ids are edited through their own state (einvoiceIds), not the form.
function formOf<T extends { taxIds?: unknown }>(contact: T) {
  const { taxIds: _stored, ...fields } = contact;
  return { ...EMPTY, ...stripNulls(fields) };
}

/**
 * Create / edit a contact in a modal. "Načíst z ARES" overwrites the
 * company fields with the registry data and marks the contact verified.
 *
 * With "Důvěrný režim" covering contacts, the name, address, contact
 * person, phone and note are encrypted here on save and opened here on
 * edit. Nothing typed into them goes to the server for suggestions: the
 * register search by name and the address typeahead are off, and "Načíst
 * z ARES" sends only the IČO.
 */
export function ContactEditor({
  open,
  onClose,
  contact,
  onSaved,
  defaultCountry = 'CZ'
}: {
  open: boolean;
  onClose: () => void;
  contact?: Contact;
  /** Country of a new customer: the company's own. */
  defaultCountry?: string;
  onSaved: (contact: Contact) => void;
}) {
  const t = useTranslations('contacts.editor');
  const tEInvoice = useTranslations('nationalEInvoice');
  const tOffline = useTranslations('offline');
  const offline = useOffline();
  const tColors = useTranslations('contacts.colors');
  const tLookup = useTranslations('companyLookup');
  const tVault = useTranslations('vault.contactEditor');
  const tLock = useTranslations('recordLock');
  const errorText = useActionError();
  const { vault, key, requestUnlock } = useVault();
  const storedSealed = contactIsSealed(contact);
  // An encrypted contact stays encrypted on save, also below Plus (the server takes ciphertext over ciphertext).
  const sealing = sealsContacts(vault) || storedSealed;
  const confidential = contactsConfidential(vault) || storedSealed;
  const [sealEmail, setSealEmail] = useState(() => isSealed(contact?.email));
  const [form, setForm] = useState<ContactInput>(() => (contact && !storedSealed ? formOf(contact) : { ...EMPTY, addressCountry: defaultCountry }));
  const locale = useLocale();
  // A Czech or Slovak customer has an 8-digit IČO; anyone else the ID of their own country (HRB, NIP, KVK…).
  const buyerCountry = (form.addressCountry || 'CZ').toUpperCase();
  // A pack that prints the buyer's head office or branch on the tax invoice (TH).
  const branchField = taxIdFields(buyerCountry).find((f) => f.column === 'tax_ids' && f.key === 'branch');
  const legacyBuyer = isLegacyCountry(buyerCountry);
  const icoLabel = legacyBuyer ? 'IČO' : (taxIdLabel(buyerCountry, 'ico', locale) ?? t('companyId'));
  const dicLabel = legacyBuyer ? 'DIČ' : (taxIdLabel(buyerCountry, 'dic', locale) ?? t('vatId'));
  // A register hit is named by its own country (an ARES hit is an IČO, a GLEIF one is not).
  const hitIdLabel = (country: string | null | undefined) =>
    partyIdLabel({ column: 'ico', partyCountry: country, tenantCountry: defaultCountry ?? 'CZ', locale, generic: { ico: t('companyId'), dic: t('vatId') } });
  const [opened, setOpened] = useState<'locked' | 'open' | 'failed'>(storedSealed ? 'locked' : 'open');

  useEffect(() => {
    if (!contact || !storedSealed || !key) return;
    let live = true;
    openContact(key, contact)
      .then((c) => {
        if (!live) return;
        setForm(formOf(c));
        setOpened('open');
      })
      .catch(() => live && setOpened('failed'));
    return () => {
      live = false;
    };
  }, [contact, storedSealed, key]);
  const [aresVerified, setAresVerified] = useState<boolean | undefined>(undefined);
  const [pending, startTransition] = useTransition();
  const [loadingAres, setLoadingAres] = useState(false);
  const [registry, setRegistry] = useCompanyRegistry();
  const [registryQuery, setRegistryQuery] = useState('');
  const [vatCheck, setVatCheck] = useState<VatPayerCheck | null>(null);
  // "Automaticky" follows the country typed below, so a German customer is looked up in the German register.
  const effectiveRegistry = registry === 'auto' ? registryForCountry(form.addressCountry) : registry;
  // With "nevím" picked, any clear answer is worth suggesting; otherwise only one that contradicts the choice.
  const unknownVat = form.isVatPayer === null || form.isVatPayer === undefined;
  const suggestVat = unknownVat
    ? vatCheck && ['payer', 'unreliable', 'valid'].includes(vatCheck.state)
      ? 'payer'
      : vatCheck && ['not_registered', 'invalid'].includes(vatCheck.state)
        ? 'non_payer'
        : null
    : suggestedVatStatus(vatCheck, form.isVatPayer ? 'payer' : 'non_payer');

  // ARES hits at once, the slow Slovak name search appended when it answers.
  const fetchRegistry = (part: RegistryPart) => async (q: string): Promise<TypeaheadGroup<AresPrefill>[]> => {
    if (part === 'slow' && !hasSlowRegistryPart(q, effectiveRegistry)) return [];
    const { ares } = await fetchContactSearch(q, effectiveRegistry, part, form.addressCountry);
    return [{ label: t('registryResults'), items: ares }];
  };
  const pickRegistry = (a: AresPrefill) => {
    setForm((f) => ({ ...f, ...stripNulls({ ...a, ico: a.ico || null, source: undefined, regNumber: undefined }), isPerson: false }));
    setAresVerified(true);
    setRegistryQuery('');
    toast({ text: t('aresLoaded'), tone: 'ok' });
  };

  const set = (key: keyof ContactInput) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));
  // How an Italian buyer receives FatturaPA; kept apart from the form so an encrypted contact's opening leaves it alone.
  const [einvoiceIds, setEinvoiceIds] = useState<EInvoiceIds>(() => pickEinvoiceIds(contact?.taxIds));
  const setEinvoiceId = (key: keyof EInvoiceIds) => (e: { target: { value: string } }) => setEinvoiceIds((ids) => ({ ...ids, [key]: e.target.value }));
  // Checked here without any directory lookup: the scheme's format and check digits only.
  const peppolTyped = (einvoiceIds.peppol ?? '').trim();
  const peppolCheck = peppolTyped ? validatePeppolParticipantId(peppolTyped) : null;
  const peppolInvalid = peppolCheck?.ok === false;
  // Comes back the next time the dialog opens after a reload. An encrypted contact is never kept.
  const draft = useDashboardDraft('contact', contact?.id, {
    state: { form, einvoiceIds, aresVerified: aresVerified ?? null },
    enabled: !confidential,
    onRestore: (d) => {
      setForm(d.form);
      setEinvoiceIds(d.einvoiceIds);
      if (d.aresVerified !== null) setAresVerified(d.aresVerified);
    }
  });

  async function fromAres() {
    const ico = (form.ico ?? '').trim();
    if (!/^\d{8}$/.test(ico)) {
      toast({ text: t('icoInvalid'), tone: 'err' });
      return;
    }
    setLoadingAres(true);
    // Encrypted contacts: only the IČO goes out, and the backend keeps no copy of the answer.
    const result = await lookupCompanyById(ico, form.addressCountry, confidential);
    setLoadingAres(false);
    if (!result.ok) {
      toast({ text: result.error === 'not_found' ? t('aresNotFound') : errorText(result.error, t('aresFailed')), tone: 'err' });
      return;
    }
    const d = result.data;
    // "Plátce DPH" is left to the VAT check suggestion below, never switched by the lookup.
    setForm((f) => ({
      ...f,
      ...stripNulls({
        legalName: d.name,
        ico: d.ico,
        dic: d.dic,
        addressStreet: d.street,
        addressCity: d.city,
        addressPostalCode: d.postalCode,
        addressCountry: d.country
      })
    }));
    setAresVerified(true);
    toast({ text: t('aresLoaded'), tone: 'ok' });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const clean = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);
    const person = form.isPerson === true;
    if (!person && peppolInvalid) {
      toast({ text: t(peppolCheck?.ok === false && peppolCheck.problem === 'checksum' ? 'peppolChecksum' : 'peppolFormat'), tone: 'err' });
      return;
    }
    const leitwegOffered = buyerHasLeitwegId(buyerCountry);
    const leitweg = normalizeLeitwegId(einvoiceIds.leitweg);
    // Checked here too, so the toast can name the field; the backend refuses it anyway.
    if (leitwegOffered && leitweg && !isValidLeitwegId(leitweg)) {
      toast({ text: tEInvoice('leitwegInvalid'), tone: 'err' });
      return;
    }
    const italian = buyerCountry === 'IT' && { tax: (einvoiceIds.tax ?? '').trim(), sdi: (einvoiceIds.sdi ?? '').trim(), pec: (einvoiceIds.pec ?? '').trim() };
    // Sent only when it was or is set, so a contact without one keeps no empty key.
    const peppol = !person && (peppolTyped || contact?.taxIds?.peppol) ? { peppol: peppolCheck?.ok ? peppolCheck.value : '' } : null;
    // A public buyer's Leitweg-ID (XRechnung / ZUGFeRD BT-10), where the buyer's pack uses it.
    const leitwegIds = leitwegOffered ? { leitweg } : null;
    // A Thai buyer's head office or branch, where the buyer's pack prints one.
    const branchIds = branchField ? { branch: (einvoiceIds.branch ?? '').trim() } : null;
    const input: ContactInput = {
      legalName: (form.legalName ?? '').trim(),
      // A private person has no IČO/DIČ – drop whatever was typed before switching.
      ico: person ? null : clean(form.ico),
      dic: person ? null : clean(form.dic),
      email: clean(form.email),
      phone: clean(form.phone),
      contactPerson: clean(form.contactPerson),
      addressStreet: clean(form.addressStreet),
      addressCity: clean(form.addressCity),
      addressPostalCode: clean(form.addressPostalCode),
      addressCountry: (form.addressCountry ?? 'CZ').toUpperCase(),
      isVatPayer: person ? false : (form.isVatPayer ?? null),
      isPerson: person,
      color: form.color ?? null,
      internalNote: clean(form.internalNote),
      // Empty strings clear stored values; FatturaPA details only for an Italian buyer.
      ...((italian || peppol || leitwegIds || branchIds) && { taxIds: { ...(italian || {}), ...(peppol ?? {}), ...(leitwegIds ?? {}), ...(branchIds ?? {}) } }),
      ...(aresVerified !== undefined && { aresVerified })
    };
    // POST's schema has no nullable ico/dic/email – omit empty ones there.
    const label = input.legalName ?? '';
    const sealedInput = async (): Promise<ContactInput | null> => {
      if (!sealing) return input;
      const k = await requestUnlock();
      return k ? sealContact(k, input, { email: sealEmail }) : null;
    };
    const omitEmpty = (i: ContactInput) => Object.fromEntries(Object.entries(i).filter(([, v]) => v !== null)) as ContactInput;
    // Without a connection a new contact waits in the offline queue; edits stay online only.
    const queue = async () => {
      if (!offline.scope) return false;
      const payload = await sealedInput();
      if (!payload) return true;
      // The label stays in this browser's queue only; the payload is what the server will get.
      await queueOffline({ kind: 'contact', scope: offline.scope, label, payload: omitEmpty(payload) });
      draft.clear();
      toast({ text: tOffline('contactQueued'), tone: 'ok' });
      onClose();
      return true;
    };
    if (!contact && !navigator.onLine && offline.scope) {
      startTransition(async () => void (await queue()));
      return;
    }
    startTransition(async () => {
      const payload = await sealedInput();
      if (!payload) return;
      let result;
      try {
        result = contact ? await updateContact(contact.id, payload) : await createContact(omitEmpty(payload));
      } catch {
        // The request itself failed (the connection dropped meanwhile).
        if (!contact && (await queue())) return;
        toast({ text: t('saveFailed'), tone: 'err' });
        return;
      }
      if (!result.ok) {
        toast({
          text: result.error === 'ico_taken' ? t('icoTaken') : result.error === 'invalid_tax_id' ? t('taxIdInvalid') : result.error === 'record_read_only' ? tLock('errors.record_read_only') : VAULT_CODES.includes(result.error) ? tVault(`errors.${result.error}`) : errorText(result.error, t('saveFailed')),
          tone: 'err'
        });
        return;
      }
      draft.clear();
      toast({ text: t('saved'), tone: 'ok' });
      if (result.data) onSaved(result.data);
    });
  }

  // Every label one line high, so inputs side by side line up even next to the DIČ badge.
  const label = 'mb-1 flex min-h-5 items-center gap-2 text-xs font-semibold text-muted-foreground';
  const field = cn(inputClass, 'h-10');
  const person = form.isPerson === true;
  // Rarely filled in, so folded away unless the contact already uses one of them.
  const hasExtra = Boolean(contact?.phone || contact?.contactPerson || contact?.color || contact?.internalNote || contact?.taxIds?.peppol);
  const kinds = [
    { value: false, icon: Building2, text: t('kindCompany') },
    { value: true, icon: User, text: t('kindPerson') }
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={contact ? t('editTitle') : t('newTitle')}
      className="max-w-xl"
      footer={
        <>
          <button type="button" className={buttonClass.secondary} onClick={onClose}>
            {t('cancel')}
          </button>
          <button type="submit" form="contact-editor" className={buttonClass.primary} disabled={pending || opened !== 'open' || !form.legalName?.trim()}>
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}
            {t('save')}
          </button>
        </>
      }
    >
      {opened !== 'open' ? (
        <div className="py-4 text-center">
          <LockKeyhole className="mx-auto h-8 w-8 text-primary" aria-hidden="true" />
          <p className="mt-2 text-sm text-muted-foreground">{opened === 'failed' ? tVault('otherKey') : tVault('locked')}</p>
          {opened === 'locked' && (
            <button type="button" onClick={() => void requestUnlock()} className={cn(buttonClass.primary, 'mt-3')}>
              {tVault('unlock')}
            </button>
          )}
        </div>
      ) : (
      <form id="contact-editor" onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <DraftNotice draft={draft} kind="contact" className="sm:col-span-2" />
        {sealing && (
          <p className="flex items-start gap-2 rounded-lg bg-secondary px-3 py-2 text-xs text-muted-foreground sm:col-span-2">
            <LockKeyhole className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            {tVault('sealedNote')}
          </p>
        )}
        {/* Drafts follow the contact; issued documents keep their issue-date copy and are never rewritten here. */}
        {sealing && contact && (
          <p className="text-xs text-muted-foreground sm:col-span-2">
            {tVault('documentsNote')}{' '}
            <Link href="/settings/confidential" className="font-semibold text-primary hover:underline">
              {tVault('documentsLink')}
            </Link>
          </p>
        )}
        <InfoHint hint={t('kindHint')} className="sm:col-span-2">
          <div role="radiogroup" aria-label={t('kind')} className="inline-flex rounded-full border border-border bg-secondary p-0.5">
            {kinds.map(({ value, icon: Icon, text }) => (
              <button
                key={text}
                type="button"
                role="radio"
                aria-checked={person === value}
                onClick={() => setForm((f) => ({ ...f, isPerson: value }))}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold transition-colors',
                  person === value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {text}
              </button>
            ))}
          </div>
        </InfoHint>
        {!person && (
        <>
        {/* The register search sends the typed name to the server, so it is off for encrypted contacts. */}
        {!confidential && (
        <div className="sm:col-span-2">
          <InfoHint hint={t('registryHint')}>
            <span className={label}>{t('registrySearch')}</span>
          </InfoHint>
          <div className="flex gap-2">
            <Typeahead<AresPrefill>
              className="min-w-0 flex-1"
              value={registryQuery}
              onChange={setRegistryQuery}
              refreshKey={effectiveRegistry}
              ariaLabel={t('registrySearch')}
              placeholder={t(`registryPlaceholder.${registry}`)}
              emptyHint={t('registryEmpty')}
              fetchGroups={fetchRegistry('fast')}
              fetchMoreGroups={fetchRegistry('slow')}
              moreLoadingHint={tLookup('searchingSlovak')}
              getKey={(a) => `${a.ico || a.dic || a.regNumber || a.legalName}-${a.addressCountry}`}
              onPick={pickRegistry}
              renderItem={(a) => (
                <span className="flex min-w-0 items-start gap-2">
                  <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{a.legalName}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {[a.ico ? `${hitIdLabel(a.addressCountry)} ${a.ico}` : (a.dic ?? a.regNumber), [a.addressCity, a.addressCountry].filter(Boolean).join(', ')]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  </span>
                </span>
              )}
            />
            <RegistryPicker value={registry} onChange={setRegistry} country={form.addressCountry} />
          </div>
        </div>
        )}
        <label className="block">
          <span className={label}>{icoLabel}</span>
          <div className="flex gap-2">
            <input
              className={cn(field, 'min-w-0 flex-1')}
              inputMode={legacyBuyer ? 'numeric' : 'text'}
              maxLength={legacyBuyer ? 8 : 20}
              value={form.ico ?? ''}
              onChange={(e) => setForm((f) => ({ ...f, ico: legacyBuyer ? e.target.value.replace(/\D/g, '') : e.target.value }))}
            />
            {/* Icon only: in a half-width column the label left the IČO field three digits wide. ARES / RPO know CZ and SK only. */}
            {legacyBuyer && (
            <button
              type="button"
              className={cn(buttonClass.secondary, 'h-10 w-10 shrink-0 px-0')}
              onClick={fromAres}
              disabled={loadingAres}
              title={t('fromAres')}
              aria-label={t('fromRegistry')}
            >
              {loadingAres ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            </button>
            )}
          </div>
        </label>
        <label className="block">
          <span className={label}>
            {dicLabel}
            <VatStatusBadge dic={form.dic ?? ''} onResult={setVatCheck} className="py-0" />
          </span>
          <input className={field} value={form.dic ?? ''} onChange={set('dic')} />
        </label>
        </>
        )}
        <label className="block sm:col-span-2">
          <span className={label}>{person ? t('personName') : t('legalName')}</span>
          <input required className={field} value={form.legalName ?? ''} onChange={set('legalName')} />
        </label>
        <label className="block sm:col-span-2">
          <span className={label}>{t('street')}</span>
          {confidential ? (
            <input className={field} value={form.addressStreet ?? ''} onChange={set('addressStreet')} />
          ) : (
            <AddressInput
              className={field}
              value={form.addressStreet ?? ''}
              country={form.addressCountry}
              onChange={(street) => setForm((f) => ({ ...f, addressStreet: street }))}
              onPick={(a) => setForm((f) => ({ ...f, addressStreet: a.street, addressCity: a.city, addressPostalCode: a.postalCode }))}
            />
          )}
        </label>
        <label className="block">
          <span className={label}>{t('city')}</span>
          <input className={field} value={form.addressCity ?? ''} onChange={set('addressCity')} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className={label}>{t('postalCode')}</span>
            <input className={field} maxLength={10} value={form.addressPostalCode ?? ''} onChange={set('addressPostalCode')} />
          </label>
          <label className="block">
            <span className={label}>{t('country')}</span>
            <input className={cn(field, 'uppercase')} maxLength={2} value={form.addressCountry ?? ''} onChange={set('addressCountry')} />
          </label>
        </div>
        <div className={cn(person && 'sm:col-span-2')}>
          <label className="block">
            <span className={label}>E-mail</span>
            <input type="email" className={field} value={form.email ?? ''} onChange={set('email')} />
          </label>
          {sealing && (
            <label className="mt-1.5 flex items-start gap-2 text-xs">
              <input type="checkbox" className="mt-0.5" checked={sealEmail} onChange={(e) => setSealEmail(e.target.checked)} />
              <span>
                <span className="font-semibold">{tVault('sealEmail')}</span>
                {sealEmail && <span className="block text-warning">{tVault('sealEmailWarning')}</span>}
              </span>
            </label>
          )}
        </div>
        {!person && (
        <label className="block">
          <span className={label}>{t('vatPayer')}</span>
          <select
            className={field}
            value={form.isVatPayer === null || form.isVatPayer === undefined ? '' : String(form.isVatPayer)}
            onChange={(e) => setForm((f) => ({ ...f, isVatPayer: e.target.value === '' ? null : e.target.value === 'true' }))}
          >
            <option value="">{t('vatUnknown')}</option>
            <option value="true">{t('vatYes')}</option>
            <option value="false">{t('vatNo')}</option>
          </select>
          {suggestVat && (
            <button
              type="button"
              className="mt-1 text-xs font-medium text-primary hover:underline"
              onClick={() => setForm((f) => ({ ...f, isVatPayer: suggestVat === 'payer' }))}
            >
              {t(suggestVat === 'payer' ? 'vatSuggestYes' : 'vatSuggestNo')}
            </button>
          )}
        </label>
        )}
        {branchField && (
          <label className="block sm:col-span-2">
            <span className={label}>
              <InfoHint hint={t('branchHint')}>{t('branch')}</InfoHint>
            </span>
            <input className={field} maxLength={16} placeholder={branchField.example} value={einvoiceIds.branch ?? ''} onChange={setEinvoiceId('branch')} />
          </label>
        )}
        {buyerCountry === 'IT' && (
          <fieldset className="grid gap-3 rounded-xl border border-border p-3 sm:col-span-2 sm:grid-cols-3">
            <legend className="px-1 text-xs font-semibold text-muted-foreground">
              <InfoHint hint={tEInvoice('contactHint')}>{tEInvoice('contactSection')}</InfoHint>
            </legend>
            <label className="block">
              <span className={label}>{tEInvoice('codiceFiscale')}</span>
              <input className={cn(field, 'uppercase')} maxLength={16} value={einvoiceIds.tax ?? ''} onChange={setEinvoiceId('tax')} />
            </label>
            <label className="block">
              <span className={label}>{tEInvoice('sdiCode')}</span>
              <input className={cn(field, 'uppercase')} maxLength={7} value={einvoiceIds.sdi ?? ''} onChange={setEinvoiceId('sdi')} />
            </label>
            <label className="block">
              <span className={label}>PEC</span>
              <input type="email" className={field} maxLength={256} value={einvoiceIds.pec ?? ''} onChange={setEinvoiceId('pec')} />
            </label>
          </fieldset>
        )}
        {buyerHasLeitwegId(buyerCountry) && !form.isPerson && (
          <label className="block sm:col-span-2">
            <span className={label}>
              <InfoHint hint={tEInvoice('leitwegHint')}>{tEInvoice('leitweg')}</InfoHint>
            </span>
            <input
              className={cn(field, 'uppercase')}
              maxLength={60}
              placeholder="04011000-1234512345-06"
              value={einvoiceIds.leitweg ?? ''}
              onChange={setEinvoiceId('leitweg')}
            />
          </label>
        )}
        <details open={hasExtra} className="group sm:col-span-2">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-sm font-semibold text-primary [&::-webkit-details-marker]:hidden">
            <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
            {t('moreDetails')}
          </summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className={label}>{t('phone')}</span>
              <input type="tel" className={field} maxLength={40} value={form.phone ?? ''} onChange={set('phone')} />
            </label>
            <label className="block">
              <span className={label}>{t('contactPerson')}</span>
              <input className={field} maxLength={255} value={form.contactPerson ?? ''} onChange={set('contactPerson')} />
            </label>
            {form.isPerson !== true && (
              <label className="block sm:col-span-2">
                <span className={label}>
                  <InfoHint hint={t('peppolHint')}>{t('peppolId')}</InfoHint>
                </span>
                <input
                  className={field}
                  maxLength={80}
                  spellCheck={false}
                  autoComplete="off"
                  placeholder="0208:0403199702"
                  aria-invalid={peppolInvalid}
                  value={einvoiceIds.peppol ?? ''}
                  onChange={setEinvoiceId('peppol')}
                />
                {peppolInvalid && (
                  <span className="mt-1 block text-xs text-destructive">{t(peppolCheck?.problem === 'checksum' ? 'peppolChecksum' : 'peppolFormat')}</span>
                )}
              </label>
            )}
            <div className="sm:col-span-2">
              <span className={label}>{t('color')}</span>
              <div role="radiogroup" aria-label={t('color')} className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  role="radio"
                  aria-checked={!form.color}
                  onClick={() => setForm((f) => ({ ...f, color: null }))}
                  className={cn(
                    'inline-flex h-7 items-center rounded-full border px-2.5 text-xs font-semibold',
                    !form.color ? 'border-primary text-primary' : 'border-border text-muted-foreground hover:bg-secondary'
                  )}
                >
                  {t('colorNone')}
                </button>
                {CONTACT_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={form.color === c}
                    aria-label={tColors(c)}
                    title={tColors(c)}
                    onClick={() => setForm((f) => ({ ...f, color: c }))}
                    className={cn(
                      'inline-flex h-7 w-7 items-center justify-center rounded-full ring-offset-2 ring-offset-card',
                      form.color === c && 'ring-2 ring-primary'
                    )}
                  >
                    <span className={cn('h-5 w-5 rounded-full', CONTACT_COLOR_DOT[c])} />
                  </button>
                ))}
              </div>
            </div>
            <label className="block sm:col-span-2">
              <InfoHint hint={t('internalNoteHint')}>
                <span className={label}>{t('internalNote')}</span>
              </InfoHint>
              <textarea
                rows={3}
                maxLength={4000}
                className={cn(inputClass, 'h-auto py-2')}
                value={form.internalNote ?? ''}
                onChange={set('internalNote')}
                placeholder={t('internalNotePlaceholder')}
              />
            </label>
          </div>
        </details>
      </form>
      )}
    </Modal>
  );
}

function stripNulls<T extends object>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== null && v !== undefined)) as Partial<T>;
}
