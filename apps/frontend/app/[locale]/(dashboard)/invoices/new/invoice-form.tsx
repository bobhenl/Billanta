'use client';

import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from 'react';
import { AI_PROMPT_KEY } from '@/components/command-palette';
import { BadgeCheck, Building2, ChevronDown, CloudOff, Copy, FileCheck2, Loader2, Lock, LockOpen, Plus, Save, SlidersHorizontal, Sparkles, Star, Trash2, Wand2, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Banner } from '@/components/banner';
import { DraftNotice } from '@/components/draft-notice';
import { useDashboardDraft } from '@/lib/use-persisted-draft';
import { MobileActionBar, actionBarItem } from '@/components/mobile-action-bar';
import { buttonClass } from '@/lib/ui-classes';
import { DictationButton } from '@/components/dictation-button';
import { FieldFinder, type FinderEntry } from '@/components/field-finder';
import { InfoHint } from '@/components/info-hint';
import { toast } from '@/components/toaster';
import { useOffline } from '@/components/offline-sync';
import { VoiceNoteRecorder } from '@/components/voice-note-recorder';
import { OFFLINE_CONTACT_PREFIX, queueOffline } from '@/lib/offline-outbox';
import { Typeahead, type TypeaheadGroup } from '@/components/typeahead';
import { RegistryPicker, useCompanyRegistry } from '@/components/registry-picker';
import { fetchContactSearch } from '@/components/company-lookup';
import { hasSlowRegistryPart, type RegistryPart } from '@/lib/company-lookup';
import { DOCUMENT_LANGUAGES, REVERSE_CHARGE_CODE_VALUES, countryFeatures, countryHolidayOn, defaultLineVatRate, currencyOptionLabel, homeCurrencyForCountry, homeRateSource, invoiceCurrencyOptions, isCountryWorkingDay, isLegacyCountry, isReverseChargeCode, nextCountryWorkingDay, vatRatesOn } from '@faktur/cz-compliance';
import { Link, useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { customerSearchRegistry, partyIdLabeler, vaultCopyKey } from '@/lib/country-ui';
import { fieldKey, formattedVars, resolveVars } from '@/lib/custom-fields';
import { InvoicePreview } from './invoice-preview';
import { NetEstimate } from '@/components/net-estimate';
import { CopyFromInvoicePanel } from './copy-from-invoice';
import { fetchExchangeRate, recentItems, saveInvoice, suggestInvoice, suggestItems } from './actions';
import { isSealed, open, type VaultKey } from '@faktur/cz-compliance';
import { docLanguageLabel } from '@/lib/doc-languages';
import { aiPromptExample } from '@/lib/ai-examples';
import { useVault } from '@/components/vault/vault-provider';
import { ConfidentialText } from '@/components/vault/confidential-text';
import { lookupPrefillByIco } from '@/lib/company-lookup-actions';
import { fetchAllContacts } from '@/lib/vault/actions';
import { contactIsSealed, contactsConfidential, matchContacts, openContact, openContacts, sealBuyer, sealsContacts } from '@/lib/vault/contacts';
import { documentKeyFor, sealDraft } from '@/lib/vault/content';
import { sealAmounts, sealCarriedPayment, sealsAmounts } from '@/lib/vault/amounts';
import { matchItemSuggestions } from '@/lib/vault/item-suggestions';
import { invalidateSealedIndex, loadSealedIndex } from '@/lib/vault/sealed-index';
import type {
  AiSettings,
  AresPrefill,
  Contact,
  CustomField,
  DocLanguage,
  DocumentType,
  FormDefaults,
  InvoiceDraftInput,
  InvoiceTemplate,
  ItemSuggestion,
  OptionalField,
  PaymentMethod,
  SelectedCustomer,
  SuggestionResult
} from './types';

type CustomerOption = { kind: 'contact'; contact: Contact } | { kind: 'ares'; ares: AresPrefill };

interface Row {
  key: number;
  description: string;
  quantity: string;
  unit: string;
  code: string;
  unitPrice: string;
  discount: string;
  vatRate: string; // '' = no VAT
  /** Price incl. VAT as typed in "prices with VAT" mode; `unitPrice` stays the net source of truth. */
  gross?: string;
}

const DUE_PRESETS = [7, 14, 30];
const PAYMENT_METHODS: PaymentMethod[] = ['bank_transfer', 'cash', 'card', 'cash_on_delivery', 'other'];
const UNITS = ['ks', 'hod', 'den', 'měs', 'm', 'm²', 'kg', 'km', 'bal'];
/** Credit notes are created from an issued invoice ("Vytvořit dobropis"), never from scratch. */
const NEW_TYPES: DocumentType[] = ['invoice', 'proforma', 'quote'];
/** Search synonyms per field (cs/sk/en, abbreviations) for the field finder. */
const FIELD_KEYWORDS: Record<string, string> = {
  documentType: 'typ doklad faktura zálohová proforma nabídka cenová ponuka quote invoice',
  customer: 'odběratel zákazník klient firma ičo dič odberateľ customer client company ares',
  items: 'položky řádky popis služba zboží cena položky items lines product service',
  itemCode: 'ean kód sku katalog code',
  unit: 'jednotka ks hod mj unit pcs hours',
  discount: 'sleva zľava procenta discount rabat',
  vatRate: 'dph sazba daň vat tax rate',
  orderNumber: 'objednávka obj číslo objednávky order po purchase',
  issuePlace: 'místo vystavení miesto město place city',
  issuedBy: 'vystavil vystavila jméno podpis issued by name signature',
  customFields: 'vlastní pole smlouva projekt custom fields contract project',
  noteBelow: 'poznámka text pod patička zápatí note footer below',
  noteAbove: 'text nad úvod úvodní note above intro',
  internalNote: 'interní poznámka soukromá internal private note',
  issueDate: 'datum vystavení dátum vystavenia issue date',
  taxableSupplyDate: 'duzp datum zdanitelného plnění dátum dodania taxable supply tax point',
  dueDate: 'splatnost datum splatnosti platnost platnosť due date validity',
  paymentMethod: 'způsob úhrady platby převod hotovost karta dobírka payment method cash card transfer',
  currency: 'měna mena eur usd czk currency',
  exchangeRate: 'kurz čnb devizový exchange rate fx',
  bankAccount: 'bankovní účet iban banka bank account',
  variableSymbol: 'vs variabilní symbol variabilný variable symbol',
  symbols: 'ks ss konstantní specifický konštantný špecifický constant specific symbol',
  language: 'jazyk dokladu jazyk čeština angličtina language english',
  reverseCharge: 'přenesená daňová povinnost prenesenie reverse charge rpdp'
};
/** Sidebar section each field lives in (they can be folded away). */
const FIELD_SECTION: Record<string, string> = {
  issueDate: 'dates',
  taxableSupplyDate: 'dates',
  dueDate: 'dates',
  paymentMethod: 'payment',
  currency: 'payment',
  exchangeRate: 'payment',
  bankAccount: 'payment',
  variableSymbol: 'payment',
  symbols: 'payment',
  language: 'settings',
  reverseCharge: 'settings'
};
const OPTIONAL_FIELDS = new Set<string>([
  'itemCode',
  'unit',
  'discount',
  'taxableSupplyDate',
  'symbols',
  'orderNumber',
  'issuePlace',
  'issuedBy',
  'noteAbove',
  'internalNote',
  'customFields',
  'language'
]);

let rowSeq = 0;
const newRow = (defaultVat: string, partial: Partial<Row> = {}): Row => ({
  key: ++rowSeq,
  description: '',
  quantity: '1',
  unit: '',
  code: '',
  unitPrice: '',
  discount: '',
  vatRate: defaultVat,
  ...partial
});

const today = () => new Date().toISOString().slice(0, 10);
const addDays = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const isoDate = (value: string | null | undefined) => (value ? value.slice(0, 10) : '');
/** YYYY-MM-DD as a local calendar date (working-day helpers ignore time zones). */
const localDay = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y!, m! - 1, d!);
};
const localIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const num = (value: string) => {
  const n = Number(value.replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};
/** Net unit price from a gross one, kept to 4 decimals so 1 000 incl. 21 % stays 1 000,00 after VAT. */
const netOf = (gross: string, rate: number) => {
  if (!gross.trim()) return '';
  return String(Math.round((num(gross) / (1 + rate / 100)) * 10000) / 10000);
};
const grossOf = (net: string, rate: number) => {
  if (!net.trim()) return '';
  return String(Math.round(num(net) * (1 + rate / 100) * 100) / 100);
};
const lineBase = (row: Row) => num(row.quantity) * num(row.unitPrice) * (1 - Math.min(100, Math.max(0, num(row.discount))) / 100);

/** `issued`: "Přesto upravit" on an issued or paid document – needs a reason, never re-issues. */
export type InvoiceFormMode =
  | { kind: 'create'; templateId?: string | null }
  | { kind: 'edit'; id: string; issued?: boolean; reason?: string; amountPaid?: number; paymentFee?: number; receivedHome?: number | null };

/**
 * The invoice form – new drafts and editing an existing one. Three ways in,
 * all ending in the same reviewed form: type it, pick from suggestions
 * (customers from your contacts + ARES, items from your past invoices), or
 * describe the invoice in a sentence and let AI pre-fill it. A draft gets its
 * number only when it is issued – either here ("Uložit a vystavit") or later
 * from its detail.
 */
/** Ready-made custom fields; the fees are typical list prices to adjust. */
const FIELD_PRESETS = {
  net: { value: '{net}', kind: 'formula', internal: true },
  afterTax: { value: '{base} - {tax}', kind: 'formula', internal: true },
  afterTaxSocial: { value: '{base} - {tax} - {social}', kind: 'formula', internal: true },
  reserve: { value: '{tax} + {social} + {health}', kind: 'formula', internal: true },
  paypal: { value: '{amount} * 3,4 % + 10', kind: 'formula', internal: true },
  stripe: { value: '{amount} * 1,5 % + 6,5', kind: 'formula', internal: true },
  wise: { value: '{amount} * 0,6 %', kind: 'formula', internal: true },
  gopay: { value: '{amount} * 1,4 % + 3', kind: 'formula', internal: true },
  deposit: { value: '50', kind: 'percent' }
} satisfies Record<string, Omit<CustomField, 'label'>>;
type FieldPresetKey = keyof typeof FIELD_PRESETS | 'margin';
const FIELD_PRESET_GROUPS: { label: string; keys: FieldPresetKey[] }[] = [
  { label: 'profit', keys: ['net', 'afterTax', 'afterTaxSocial', 'reserve', 'margin'] },
  { label: 'fees', keys: ['paypal', 'stripe', 'wise', 'gopay'] },
  { label: 'customer', keys: ['deposit'] }
];

export function InvoiceForm({
  mode = { kind: 'create' },
  defaults,
  ai,
  starred = [],
  template = null,
  confidential
}: {
  /** "Důvěrný režim" is on: texts can be encrypted in the browser before saving (ConfidentialInvoiceForm). */
  confidential?: {
    sealByDefault: boolean;
    getKey: () => Promise<VaultKey | null>;
    keySource?: InvoiceTemplate | null;
    /** The starting point's customer was encrypted (category "contacts"): its copies on the document stay encrypted. */
    buyerSealed?: boolean;
    /** The starting point's amounts were encrypted (category "amounts"): they stay encrypted, the server refuses plain ones over them. */
    amountsSealed?: boolean;
  };
  mode?: InvoiceFormMode;
  defaults: FormDefaults;
  ai: AiSettings | null;
  /** Starred customers, offered as one-tap picks while no customer is chosen. */
  starred?: Contact[];
  /** Start from a duplicated invoice, a saved template, a chosen customer, or (edit) the draft itself. */
  template?: InvoiceTemplate | null;
}) {
  const t = useTranslations('invoiceForm');
  const tDoc = useTranslations('doc');
  const tHoliday = useTranslations('holidays');
  const tLookup = useTranslations('companyLookup');
  const tOffline = useTranslations('offline');
  const tVault = useTranslations('vault.editor');
  const offline = useOffline();
  // Contacts written offline and not synced yet: pickable like starred ones (docs/offline-drafts-plan.md).
  const queuedContacts = useMemo(
    () =>
      offline.items.flatMap((item): Contact[] =>
        item.kind === 'contact'
          ? [
              {
                id: OFFLINE_CONTACT_PREFIX + item.id,
                legalName: item.payload.legalName ?? item.label,
                ico: item.payload.ico ?? null,
                dic: item.payload.dic ?? null,
                email: item.payload.email ?? null,
                contactPerson: item.payload.contactPerson ?? null,
                addressStreet: item.payload.addressStreet ?? null,
                addressCity: item.payload.addressCity ?? null,
                addressPostalCode: item.payload.addressPostalCode ?? null,
                addressCountry: item.payload.addressCountry ?? 'CZ',
                isVatPayer: item.payload.isVatPayer ?? null,
                isStarred: false,
                isPerson: item.payload.isPerson
              }
            ]
          : []
      ),
    [offline.items]
  );
  const sellerCountry = defaults.sellerCountry ?? 'CZ';
  const sellerRegion = defaults.sellerRegion ?? null;
  const home = homeCurrencyForCountry(sellerCountry);
  // The rate field shows the rate the way its source quotes it (ČNB: CZK per unit, ECB: units per
  // euro); the API stores home currency per unit. For EUR that is 1/x, which is its own inverse.
  const quoted = (rate: number) => (home === 'EUR' ? 1 / rate : rate);
  // ČNB for crowns, the ECB for the euro, the home country's own list for the rest (HMRC, NBP, Riksbank…);
  // the backend falls back to an ECB cross rate where that list has no rate.
  const rateSource = home === 'CZK' ? 'ČNB' : (homeRateSource(home)?.spec.short ?? 'ECB');
  const locale = useLocale();
  const router = useRouter();
  const editing = mode.kind === 'edit';
  // The shared list the API accepts, home currency first. An edited document
  // keeps a legacy currency it already has (an imported BGN invoice).
  const currencies = invoiceCurrencyOptions(home, locale, editing ? template?.currency : null);
  const issuedEdit = mode.kind === 'edit' && Boolean(mode.issued);
  const [editReason, setEditReason] = useState(mode.kind === 'edit' ? mode.reason ?? '' : '');
  const { vatPayer } = defaults;
  const legacySeller = isLegacyCountry(sellerCountry);
  // The AI box's example: customer, ID, tax and prices from the seller's own country.
  const aiExample = legacySeller ? null : aiPromptExample(sellerCountry, locale);
  const tEditor = useTranslations('contacts.editor');
  const idLabel = partyIdLabeler(sellerCountry, locale, { ico: tEditor('companyId'), dic: tEditor('vatId') });
  // A new line starts on the tax country's standard rate today (21 % CZ, 23 % SK, 19 % DE…).
  const defaultVat = String(defaultLineVatRate(sellerCountry, vatPayer, today()) ?? '');
  // A blank new invoice (no copy, no template; a chosen customer alone still
  // counts) starts from Settings → Faktury → Výchozí hodnoty.
  const blank = mode.kind === 'create' && !template?.items && !template?.templateName && template?.sourceNumber === undefined ? defaults.blank : undefined;

  const [documentType, setDocumentType] = useState<DocumentType>(template?.documentType ?? 'invoice');
  const [customer, setCustomer] = useState<SelectedCustomer | null>(() => {
    const contact = template?.contact ?? blank?.contact;
    return contact ? { kind: 'contact', id: contact.id, contact } : null;
  });
  const [customerQuery, setCustomerQuery] = useState('');
  // The document keeps its own copy: an edit or a copy shows what it had, a fresh pick the contact's.
  const [buyerContactPerson, setBuyerContactPerson] = useState(
    () => template?.buyerContactPerson ?? (template?.contact ?? blank?.contact)?.contactPerson ?? ''
  );
  const chooseCustomer = (next: SelectedCustomer) => {
    setCustomer(next);
    setBuyerContactPerson(next.kind === 'contact' ? (next.contact.contactPerson ?? '') : '');
  };
  // "Důvěrný režim" with encrypted contacts: names are matched here, never typed to the server.
  const vaultState = useVault();
  const contactsLocal = contactsConfidential(vaultState.vault);
  const sealsBuyer = contactsLocal && (sealsContacts(vaultState.vault) || Boolean(confidential?.buyerSealed));
  // A customer still encrypted in the state (a starred pick or the default customer) is opened once the key is here.
  useEffect(() => {
    const k = vaultState.key;
    if (!k) return;
    const sealedContact = customer?.kind === 'contact' && contactIsSealed(customer.contact);
    if (!sealedContact && !isSealed(buyerContactPerson)) return;
    let live = true;
    void (async () => {
      const contact = customer?.kind === 'contact' && sealedContact ? await openContact(k, customer.contact).catch(() => null) : null;
      const person = isSealed(buyerContactPerson) ? await open(k, buyerContactPerson).catch(() => null) : buyerContactPerson;
      if (!live) return;
      if (contact && customer?.kind === 'contact') setCustomer({ ...customer, contact });
      if (person !== null) setBuyerContactPerson(person);
    })();
    return () => {
      live = false;
    };
  }, [vaultState.key, customer, buyerContactPerson]);
  const openedContacts = useRef<Promise<Contact[]> | null>(null);
  const localContacts = async () => {
    const k = vaultState.key ?? (await vaultState.requestUnlock());
    if (!k) return [];
    openedContacts.current ??= fetchAllContacts().then(async (r) => (r.ok ? openContacts(k, r.value) : []));
    return openedContacts.current;
  };
  const [registry, setRegistry] = useCompanyRegistry();
  // "Auto" searches the seller's own register (ARES for CZ, the CRO for IE…), not ARES for everyone.
  const searchRegistry = customerSearchRegistry(registry, sellerCountry);
  const [issueDate, setIssueDate] = useState(() => isoDate(template?.issueDate) || today());
  const [dueDate, setDueDate] = useState(
    () => isoDate(template?.dueDate) || addDays(isoDate(template?.issueDate) || today(), template?.dueInDays ?? defaults.dueDays)
  );
  const dueHoliday = /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? countryHolidayOn(localDay(dueDate), sellerCountry, sellerRegion) : null;
  // Pack holidays carry no name yet, so the warning names the country instead.
  const holidayName = (h: { key: string; name: string }) =>
    h.name ? (tHoliday.has(h.key) ? tHoliday(h.key) : h.name) : (new Intl.DisplayNames([locale], { type: 'region' }).of(sellerCountry) ?? sellerCountry);
  const [taxableSupplyDate, setTaxableSupplyDate] = useState(() => isoDate(template?.taxableSupplyDate));
  // The rates in force on the taxable supply day (else the issue day): a Slovak invoice for December 2024 work still offers 20 %.
  const vatRates = vatRatesOn(sellerCountry, (/^\d{4}-\d{2}-\d{2}$/.test(taxableSupplyDate) && taxableSupplyDate) || issueDate || today()).map(String);
  const [currency, setCurrency] = useState(() => {
    const wanted = template?.currency ?? blank?.currency;
    return wanted && currencies.includes(wanted) ? wanted : home;
  });
  const [exchangeRate, setExchangeRate] = useState(() =>
    Number(template?.exchangeRate) > 0 ? String(Number(quoted(Number(template!.exchangeRate)).toFixed(4))) : ''
  );
  const [bankAccountId, setBankAccountId] = useState(() => {
    const wanted = template?.bankAccountId ?? blank?.bankAccountId;
    return wanted && defaults.bankAccounts.some((a) => a.id === wanted) ? wanted : '';
  });
  const [loadingRate, setLoadingRate] = useState(false);
  // A draft made from a bank or PayPal payment already carries what was paid; show it instead of hiding it.
  const [paidValue, setPaidValue] = useState(() =>
    mode.kind === 'edit' && !mode.issued && mode.amountPaid && mode.amountPaid > 0 ? String(mode.amountPaid) : ''
  );
  const [paidUnit, setPaidUnit] = useState<'amount' | 'percent'>('amount');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(template?.paymentMethod ?? defaults.paymentMethod);
  const [paymentMethodLabel, setPaymentMethodLabel] = useState(template?.paymentMethodLabel ?? '');
  const [paymentInstructions, setPaymentInstructions] = useState(template?.paymentInstructions ?? '');
  const customMethods = defaults.customPaymentMethods ?? [];
  // Select value: a built-in key, `custom:<id>`, or `custom:` for a label no longer in the settings.
  const paymentChoice = paymentMethodLabel ? `custom:${customMethods.find((m) => m.label === paymentMethodLabel)?.id ?? ''}` : paymentMethod;
  const choosePayment = (value: string) => {
    if (value.startsWith('custom:')) {
      const def = customMethods.find((m) => `custom:${m.id}` === value);
      if (!def) return;
      setPaymentMethod(def.base);
      setPaymentMethodLabel(def.label);
      setPaymentInstructions(def.instructions ?? '');
    } else {
      setPaymentMethod(value as PaymentMethod);
      setPaymentMethodLabel('');
      setPaymentInstructions('');
    }
  };
  const [variableSymbol, setVariableSymbol] = useState(template?.variableSymbol ?? '');
  const [constantSymbol, setConstantSymbol] = useState(template?.constantSymbol ?? '');
  const [specificSymbol, setSpecificSymbol] = useState(template?.specificSymbol ?? '');
  const [orderNumber, setOrderNumber] = useState(template?.orderNumber ?? '');
  const [language, setLanguage] = useState<DocLanguage>(template?.language ?? defaults.language);
  const [reverseCharge, setReverseCharge] = useState(Boolean(template?.reverseCharge));
  const [reverseChargeCode, setReverseChargeCode] = useState<string>(() => {
    const code = template?.reverseChargeCode;
    return isReverseChargeCode(code) ? code : '';
  });
  // Kontrolní hlášení A.1 needs the code only when the buyer has a Czech DIČ.
  const customerDic = customer?.kind === 'contact' ? customer.contact.dic : (customer?.ares.dic ?? null);
  // Most documents never use reverse charge, so it waits behind a chip unless this
  // document has it or the buyer's VAT number is from another country (the usual case).
  const [reverseChargeOpened, setReverseChargeOpened] = useState(Boolean(template?.reverseCharge));
  const foreignBuyerVat = /^[A-Z]{2}/i.test(customerDic?.trim() ?? '') && !customerDic!.trim().toUpperCase().startsWith(sellerCountry === 'GR' ? 'EL' : sellerCountry.toUpperCase());
  const showReverseCharge = reverseChargeOpened || reverseCharge || foreignBuyerVat;
  // US sales tax and HK have no reverse charge; a document that already has it keeps the box to untick it.
  const reverseChargeOffered = vatPayer && (countryFeatures(sellerCountry).reverseCharge || reverseCharge);
  const domesticReverseCharge = vatPayer && reverseCharge && countryFeatures(sellerCountry).domesticReverseChargeCodes && /^CZ/i.test(customerDic?.trim() ?? '');
  // bitfaktura-style "I enter prices incl. VAT"; the default lives in Settings → Invoices.
  const [grossPrices, setGrossPricesState] = useState(defaults.prefs.pricesIncludeVat);
  const [noteAbove, setNoteAbove] = useState(template?.noteAbove ?? blank?.noteAbove ?? '');
  const [noteBelow, setNoteBelow] = useState(() => (template && template.noteBelow !== undefined ? template.noteBelow ?? '' : defaults.noteBelow ?? ''));
  const [internalNote, setInternalNote] = useState(template?.internalNote ?? '');
  const { prefs } = defaults;
  const [issuePlace, setIssuePlace] = useState(() => template?.issuePlace ?? (editing ? '' : prefs.defaultIssuePlace ?? ''));
  const [issuedByName, setIssuedByName] = useState(() => template?.issuedByName ?? (editing ? '' : prefs.defaultIssuedBy ?? ''));
  const [customFields, setCustomFields] = useState<CustomField[]>(() => {
    const existing = template?.customFields ?? [];
    const preset = prefs.customFieldLabels.filter((label) => !existing.some((f) => f.label === label)).map((label) => ({ label, value: '' }));
    return [...existing, ...preset];
  });

  const [rows, setRows] = useState<Row[]>(() =>
    template?.items?.length
      ? template.items.map((item) =>
          newRow(defaultVat, {
            description: item.description,
            quantity: String(item.quantity),
            unit: item.unit ?? '',
            code: item.code ?? '',
            unitPrice: String(item.unitPrice),
            discount: item.discountPercent ? String(item.discountPercent) : '',
            vatRate: vatPayer ? (item.vatRate == null ? '' : String(item.vatRate)) : ''
          })
        )
      : blank?.items.length
        ? blank.items.map((item) =>
            newRow(defaultVat, {
              description: item.description,
              quantity: String(item.quantity),
              unit: item.unit ?? '',
              unitPrice: item.unitPrice ? String(item.unitPrice) : '',
              vatRate: vatPayer ? (item.vatRate == null ? '' : String(item.vatRate)) : ''
            })
          )
        : [newRow(defaultVat)]
  );
  // Optional fields: expanded when the company wants them (Nastavení →
  // Faktury) or when the document already has a value; otherwise one
  // "+ field" chip away.
  const [shown, setShown] = useState<Record<OptionalField, boolean>>(() => {
    const items: { code?: string | null; unit?: string | null; discountPercent?: number }[] = template?.items ?? blank?.items ?? [];
    const has: Record<OptionalField, boolean> = {
      itemCode: items.some((i) => i.code),
      unit: items.some((i) => i.unit),
      discount: items.some((i) => i.discountPercent),
      taxableSupplyDate: Boolean(template?.taxableSupplyDate),
      symbols: Boolean(template?.constantSymbol || template?.specificSymbol),
      orderNumber: Boolean(template?.orderNumber),
      issuePlace: Boolean(template?.issuePlace),
      issuedBy: Boolean(template?.issuedByName),
      noteAbove: Boolean(template?.noteAbove ?? blank?.noteAbove),
      internalNote: Boolean(template?.internalNote),
      // Preset labels from settings only make sense if the editor is visible.
      customFields: Boolean(template?.customFields?.some((f) => f.value)) || prefs.customFieldLabels.length > 0,
      language: Boolean(template?.language && template.language !== defaults.language)
    };
    return Object.fromEntries(Object.entries(prefs.show).map(([k, v]) => [k, v || has[k as OptionalField]])) as Record<OptionalField, boolean>;
  });
  const reveal = (f: OptionalField) => setShown((current) => ({ ...current, [f]: true }));
  const [collapsed, setCollapsed] = useCollapsedSections();
  // The side preview: open by default on wide screens, closed on phones; the choice is remembered.
  const [previewOpen, setPreviewOpen] = useState(false);
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem('invoiceForm.preview');
      setPreviewOpen(stored ? stored === '1' : window.matchMedia('(min-width: 1280px)').matches);
    } catch {
      setPreviewOpen(window.matchMedia('(min-width: 1280px)').matches);
    }
  }, []);
  const togglePreview = () =>
    setPreviewOpen((open) => {
      try {
        window.localStorage.setItem('invoiceForm.preview', open ? '0' : '1');
      } catch {
        // not persisted; fine
      }
      return !open;
    });
  const [paidOpen, setPaidOpen] = useState(() => paidValue !== '');

  const [prefilledByAi, setPrefilledByAi] = useState(false);
  const [error, setErrorText] = useState<string | null>(null);
  // On a phone the banner sits below the whole form, out of sight of the save button that
  // failed; every new error (even the same text again) scrolls it into view and focuses it.
  const [errorTick, setErrorTick] = useState(0);
  const errorRef = useRef<HTMLDivElement>(null);
  const setError = (message: string | null) => {
    setErrorText(message);
    if (message) setErrorTick((n) => n + 1);
  };
  useEffect(() => {
    const box = errorRef.current;
    if (!errorTick || !box) return;
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
    box.focus({ preventScroll: true });
  }, [errorTick]);
  const [saving, startSaving] = useTransition();
  const [savingIntent, setSavingIntent] = useState<'draft' | 'issue' | null>(null);

  const [aiOpen, setAiOpen] = useState(false);
  // Encrypt this document's texts on save. While on, nothing typed here goes to the server in plain text,
  // except an AI run the member ticks for (item suggestions are matched in the browser).
  const [sealIt, setSealIt] = useState(Boolean(confidential?.sealByDefault));
  const sealing = Boolean(confidential && sealIt);
  // Amounts follow the texts' switch while the category is on; once sealed they stay sealed.
  const sealsAmountsNow = Boolean(confidential && ((sealIt && sealsAmounts(vaultState.vault)) || confidential.amountsSealed));
  const vaultSession = useVault();
  const [recentPlain] = useState<{ list: Promise<ItemSuggestion[]> | null }>({ list: null });
  // Encrypting: the item box asks nothing with the typed text. Plain history (fetched once, no query)
  // and this browser's opened encrypted history are matched here. Encrypted history is offered only
  // here, so its text never ends up in a plain document by a click.
  const itemSuggestionsFor = async (q: string): Promise<ItemSuggestion[]> => {
    if (!sealing) return suggestItems(q);
    if (q.trim().length < 2) return [];
    recentPlain.list ??= recentItems();
    const { tenantId, key } = vaultSession;
    const [plain, index] = await Promise.all([recentPlain.list, tenantId && key ? loadSealedIndex(tenantId, key).catch(() => null) : null]);
    // A sealed item this key could not open has no price to suggest.
    const opened = index
      ? [...index.entries.values()].flatMap((e) => e.items.flatMap((i) => (i.unitPrice == null ? [] : [{ description: i.description, unitPrice: i.unitPrice, vatRate: i.vatRate, lastUsed: i.createdAt }])))
      : [];
    return matchItemSuggestions([...opened, ...plain], q);
  };
  const [copyOpen, setCopyOpen] = useState(false);
  const [aiText, setAiText] = useState('');
  // Per run, never remembered: sending an encrypted document's text to AI is a choice made each time.
  const [aiConsent, setAiConsent] = useState(false);
  const [aiBusy, startAi] = useTransition();
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiNote, setAiNote] = useState<string | null>(null);
  // `?dictate=1` (dashboard tile "Nadiktovat fakturu"): open the AI box and start the mic.
  const [dictateNow, setDictateNow] = useState(false);
  const aiUsable = Boolean(ai && ai.mode !== 'off' && (ai.mode === 'own' ? ai.hasOwnKey : ai.platformAvailable));

  // The unsaved invoice survives a reload (iOS drops background tabs). A copy, a template or
  // a chosen customer from the URL starts fresh each time, so it is not kept; an AI request
  // handed over from the palette or the dictate tile is kept but does not bring an old draft back.
  // Never in "Důvěrný režim": the draft would be the plaintext the vault keeps off disk.
  const [aiHandoff] = useState(() => {
    try {
      return Boolean(sessionStorage.getItem(AI_PROMPT_KEY)) || new URLSearchParams(window.location.search).get('dictate') === '1';
    } catch {
      return false;
    }
  });
  const prefilled = mode.kind === 'create' && Boolean(template && (template.contact || template.items || template.templateName || template.sourceNumber !== undefined));
  const draftState = {
    day: today(),
    documentType,
    customer,
    customerQuery,
    buyerContactPerson,
    issueDate,
    dueDate,
    taxableSupplyDate,
    currency,
    exchangeRate,
    bankAccountId,
    paidValue,
    paidUnit,
    paidOpen,
    paymentMethod,
    paymentMethodLabel,
    paymentInstructions,
    variableSymbol,
    constantSymbol,
    specificSymbol,
    orderNumber,
    language,
    reverseCharge,
    reverseChargeCode,
    reverseChargeOpened,
    grossPrices,
    noteAbove,
    noteBelow,
    internalNote,
    issuePlace,
    issuedByName,
    customFields,
    rows: rows.map(({ key: _key, ...row }) => row),
    shown,
    prefilledByAi,
    aiText,
    editReason
  };
  const draft = useDashboardDraft(mode.kind === 'edit' ? 'invoice' : `invoice-${template?.documentType ?? 'invoice'}`, mode.kind === 'edit' ? mode.id : null, {
    state: draftState,
    enabled: !confidential && !prefilled,
    restore: !aiHandoff,
    onRestore: (d) => {
      setDocumentType(d.documentType);
      setCustomer(d.customer);
      setCustomerQuery(d.customerQuery);
      setBuyerContactPerson(d.buyerContactPerson);
      // A new invoice's dates are today's; yesterday's would go out unnoticed. An edit keeps its own.
      if (editing || d.day === today()) {
        setIssueDate(d.issueDate);
        setDueDate(d.dueDate);
        setTaxableSupplyDate(d.taxableSupplyDate);
      }
      if (currencies.includes(d.currency)) setCurrency(d.currency);
      setExchangeRate(d.exchangeRate);
      if (!d.bankAccountId || defaults.bankAccounts.some((a) => a.id === d.bankAccountId)) setBankAccountId(d.bankAccountId);
      setPaidValue(d.paidValue);
      setPaidUnit(d.paidUnit);
      setPaidOpen(d.paidOpen);
      setPaymentMethod(d.paymentMethod);
      setPaymentMethodLabel(d.paymentMethodLabel);
      setPaymentInstructions(d.paymentInstructions);
      setVariableSymbol(d.variableSymbol);
      setConstantSymbol(d.constantSymbol);
      setSpecificSymbol(d.specificSymbol);
      setOrderNumber(d.orderNumber);
      setLanguage(d.language);
      setReverseCharge(d.reverseCharge);
      setReverseChargeCode(d.reverseChargeCode);
      setReverseChargeOpened(d.reverseChargeOpened);
      setGrossPricesState(d.grossPrices);
      setNoteAbove(d.noteAbove);
      setNoteBelow(d.noteBelow);
      setInternalNote(d.internalNote);
      setIssuePlace(d.issuePlace);
      setIssuedByName(d.issuedByName);
      setCustomFields(d.customFields);
      if (d.rows.length) setRows(d.rows.map((row) => ({ ...row, key: ++rowSeq })));
      setShown(d.shown);
      setPrefilledByAi(d.prefilledByAi);
      setAiText(d.aiText);
      if (d.aiText) setAiOpen(true);
      setEditReason(d.editReason);
    }
  });

  const isQuote = documentType === 'quote';
  // Offline, a new invoice can still take a voice note: it is queued and becomes a draft for review once synced.
  // Not for quotes, the backend turns a note into an invoice.
  const voiceOffline = !offline.online && Boolean(offline.scope) && mode.kind === 'create' && !isQuote;
  const money = useMemo(() => new Intl.NumberFormat(locale, { style: 'currency', currency }), [locale, currency]);
  const totals = useMemo(() => {
    const byRate = new Map<string, { base: number; vat: number }>();
    let base = 0;
    let vat = 0;
    for (const row of rows) {
      if (!row.description.trim() && !row.unitPrice) continue;
      const line = lineBase(row);
      const rate = vatPayer && row.vatRate !== '' ? num(row.vatRate) : null;
      const lineVat = rate != null && !reverseCharge ? (line * rate) / 100 : 0;
      base += line;
      vat += lineVat;
      if (rate != null) {
        const key = String(rate);
        const bucket = byRate.get(key) ?? { base: 0, vat: 0 };
        bucket.base += line;
        bucket.vat += lineVat;
        byRate.set(key, bucket);
      }
    }
    return { base, vat, total: base + vat, byRate: [...byRate.entries()].sort((a, b) => Number(b[0]) - Number(a[0])) };
  }, [rows, vatPayer, reverseCharge]);
  const paidNumber = Number(paidValue.replace(',', '.')) || 0;
  // Partial payment received up front (bitfaktura-style), as an amount or % of the total.
  const paidAmount = paidNumber > 0 ? Math.min(totals.total, Math.round((paidUnit === 'percent' ? (totals.total * paidNumber) / 100 : paidNumber) * 100) / 100) : undefined;
  // Mirrors the backend's prepaidInFull: issuing such a document marks it paid.
  const paidInFull = Boolean(paidAmount && totals.total > 0 && paidAmount >= totals.total - 0.005);

  const fieldMoney = new Intl.NumberFormat(locale, { style: 'currency', currency });
  // Numbers behind amount / % / formula custom fields, for the live preview.
  const fieldVars = useMemo(
    () => resolveVars(customFields, { totalWithoutVat: totals.base, totalVat: totals.vat, totalWithVat: totals.total }, paidAmount, defaults.companyVars),
    [customFields, totals, paidAmount, defaults.companyVars]
  );
  // What `{placeholders}` in the notes turn into, as far as the form knows
  // already; the rest (number, link…) is filled in when the PDF is made.
  const noteVars = useMemo(() => {
    const date = (iso: string) => (iso ? new Intl.DateTimeFormat(locale).format(new Date(`${iso}T12:00:00`)) : '');
    const who = customer ? (customer.kind === 'contact' ? customer.contact : customer.ares) : null;
    const now = new Date();
    return {
      ...Object.fromEntries((defaults.companyVars ?? []).map((v) => [v.key, v.value])),
      ...formattedVars(fieldVars, (n) => new Intl.NumberFormat(locale, { style: 'currency', currency }).format(n)),
      // A customer not opened yet never puts its ciphertext into the texts.
      customer: isSealed(who?.legalName) ? '' : (who?.legalName ?? ''),
      customer_ico: who?.ico ?? '',
      issue_date: date(issueDate),
      due_date: date(dueDate),
      vs: variableSymbol,
      today: new Intl.DateTimeFormat(locale).format(now),
      year: String(now.getFullYear())
    } as Record<string, string>;
  }, [defaults.companyVars, fieldVars, currency, customer, issueDate, dueDate, variableSymbol, locale]);
  const notePreview = (text: string) =>
    /\{[a-z_][a-z0-9_]*\}/.test(text) ? (
      <span className="block rounded-md bg-secondary/60 px-2.5 py-1.5 text-xs text-muted-foreground">
        <span className="font-semibold text-foreground">{t('notes.preview')}: </span>
        {text.split(/(\{[a-z_][a-z0-9_]*\})/).map((part, i) => {
          const key = /^\{([a-z_][a-z0-9_]*)\}$/.exec(part)?.[1];
          if (!key) return part;
          const value = noteVars[key];
          return value ? (
            <span key={i} className="font-medium text-foreground">{value}</span>
          ) : (
            <span key={i} title={t('notes.previewLater')} className="rounded bg-primary/10 px-1 font-mono text-primary">{part}</span>
          );
        })}
      </span>
    ) : null;
  const companyNumberVars = (defaults.companyVars ?? []).filter((v) => v.value.trim() && Number.isFinite(Number(v.value.replace(/\s/g, '').replace(',', '.'))));
  const addFieldPreset = (preset: FieldPresetKey) => {
    const costs = t('fields.presets.costsLabel');
    const made: CustomField[] =
      preset === 'margin'
        ? [
            { label: costs, value: '0', kind: 'amount', internal: true },
            { label: t('fields.presets.margin'), value: `{base} - {${fieldKey(costs)}}`, kind: 'formula', internal: true }
          ]
        : [{ label: t(`fields.presets.${preset}`), ...FIELD_PRESETS[preset] }];
    setCustomFields((cur) => [...cur.filter((f) => f.label.trim() || f.value.trim()), ...made].slice(0, 10));
  };

  // Rate a gross price is converted at: none for non-payers and reverse charge.
  const grossRate = (row: Row) => (vatPayer && !reverseCharge && row.vatRate !== '' ? num(row.vatRate) : 0);
  const grossMode = grossPrices && vatPayer && !reverseCharge;
  const updateRow = (key: number, patch: Partial<Row>) =>
    setRows((current) =>
      current.map((row) => {
        if (row.key !== key) return row;
        const next = { ...row, ...patch };
        // A net price set from elsewhere (pick, AI) replaces a typed gross one.
        if (patch.unitPrice !== undefined && patch.gross === undefined) next.gross = undefined;
        // Changing the rate keeps the gross price the person typed.
        else if (patch.vatRate !== undefined && next.gross !== undefined) next.unitPrice = netOf(next.gross, grossRate(next));
        return next;
      })
    );
  const setGrossPrices = (on: boolean) => {
    setGrossPricesState(on);
    if (!on) setRows((current) => current.map((row) => ({ ...row, gross: undefined })));
  };
  const duplicateRow = (key: number) =>
    setRows((current) => current.flatMap((row) => (row.key === key ? [row, { ...row, key: ++rowSeq }] : [row])));

  const fetchCustomers = async (q: string): Promise<TypeaheadGroup<CustomerOption>[]> => {
    // Own contacts first – instant; the registers (slower, abroad even more) arrive in registryFetchers.
    const { contacts } = contactsLocal ? { contacts: matchContacts(await localContacts(), q) } : await fetchContactSearch(q, 'none');
    return [{ label: t('customer.yourContacts'), items: contacts.map((contact) => ({ kind: 'contact' as const, contact })) }];
  };
  const registryPart = (part: RegistryPart) => async (q: string): Promise<TypeaheadGroup<CustomerOption>[]> => {
    if (part === 'slow' && !hasSlowRegistryPart(q, searchRegistry)) return [];
    if (contactsLocal) {
      // Only an exact Czech IČO goes out (to ARES), once; a known one is already among the own contacts.
      const ico = q.replace(/\s+/g, '');
      if (!legacySeller || part === 'slow' || !/^\d{8}$/.test(ico) || (await localContacts()).some((c) => c.ico === ico)) return [];
      const hit = await lookupPrefillByIco(ico);
      return hit ? [{ label: t(legacySeller ? 'customer.fromAres' : 'customer.fromRegistersGeneric'), items: [{ kind: 'ares' as const, ares: hit }] }] : [];
    }
    const { ares } = await fetchContactSearch(q, searchRegistry, part, sellerCountry);
    return [{ label: t(legacySeller ? 'customer.fromAres' : 'customer.fromRegistersGeneric'), items: ares.map((a) => ({ kind: 'ares' as const, ares: a })) }];
  };
  // ARES first, the Slovak RPO name search (seconds) after it, appended under the same heading.
  const registryFetchers = [registryPart('fast'), registryPart('slow')];

  const applySuggestion = ({ suggestion, contact, ares }: SuggestionResult) => {
    if (contact) {
      chooseCustomer({ kind: 'contact', id: contact.id, contact });
    } else if (ares) {
      chooseCustomer({ kind: 'ares', ares });
    } else if (suggestion.customer.ico || suggestion.customer.vat_id || suggestion.customer.name) {
      // Not found anywhere: put what was said into the search box so the
      // person can pick or create the right company.
      setCustomer(null);
      setCustomerQuery(suggestion.customer.ico || suggestion.customer.vat_id || suggestion.customer.name || '');
    }
    if (suggestion.items.length > 0) {
      setRows(
        suggestion.items.map((item) =>
          newRow(defaultVat, {
            description: item.description,
            quantity: String(item.quantity),
            unitPrice: String(item.unit_price),
            vatRate: vatPayer ? String(item.vat_rate ?? defaultVat) : ''
          })
        )
      );
    }
    if (currencies.includes(suggestion.currency)) setCurrency(suggestion.currency);
    const issue = suggestion.issue_date && /^\d{4}-\d{2}-\d{2}$/.test(suggestion.issue_date) ? suggestion.issue_date : issueDate;
    setIssueDate(issue);
    if (suggestion.due_in_days != null && suggestion.due_in_days >= 0) setDueDate(addDays(issue, suggestion.due_in_days));
    setPrefilledByAi(true);
    setAiNote(t('ai.applied'));
  };

  const runAi = (text: string = aiText) => {
    // Encrypting: the text leaves the browser only with this run's own tick.
    if (sealing && !aiConsent) return;
    setAiError(null);
    setAiNote(null);
    // The text stays in the box, so it can be run once the connection is back.
    if (!navigator.onLine) return setAiError(tOffline('aiNeedsConnection'));
    const confidentialRun = sealing;
    setAiConsent(false);
    startAi(async () => {
      let response: Awaited<ReturnType<typeof suggestInvoice>>;
      try {
        response = await suggestInvoice(text, { confidential: confidentialRun });
      } catch {
        setAiError(navigator.onLine ? t('errors.ai_provider_unavailable') : tOffline('aiNeedsConnection'));
        return;
      }
      if (response.ok) applySuggestion(response.result);
      else setAiError(t.has(`errors.${response.error}`) ? t(`errors.${response.error}`) : t('errors.ai_provider_unavailable'));
    });
  };

  // Handoff from the Ctrl+K palette ("Vytvořit fakturu s AI: …"): take the
  // typed request and run it right away when AI is available.
  useEffect(() => {
    if (editing) return;
    let prompt: string | null = null;
    try {
      prompt = sessionStorage.getItem(AI_PROMPT_KEY);
      sessionStorage.removeItem(AI_PROMPT_KEY);
    } catch {
      return;
    }
    if (!prompt?.trim()) {
      if (new URLSearchParams(window.location.search).get('dictate') === '1') {
        setAiOpen(true);
        setDictateNow(true);
      }
      return;
    }
    setAiOpen(true);
    setAiText(prompt);
    if (aiUsable && !sealing && prompt.trim().length >= 3) runAi(prompt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (editing || navigator.onLine) return;
    const type = new URLSearchParams(window.location.search).get('type');
    if (type === 'invoice' || type === 'proforma' || type === 'quote') setDocumentType(type);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ctrl+S saves, Ctrl+Shift+S saves and issues (listed in the "?" help sheet).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== 's') return;
      // A dialog on top (e.g. a new customer) saves its own form instead.
      if (event.defaultPrevented || document.querySelector('dialog[open], [aria-modal="true"]')) return;
      event.preventDefault();
      if (!saving) submit(event.shiftKey);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // Re-bound every render so `submit` sees the current form state.
  });

  const submit = (issue: boolean) => {
    setError(null);
    // A draft can wait for its customer (or be sent to them to fill in); issuing cannot.
    if (!customer && (issue || issuedEdit)) return setError(t('errors.customer_required'));
    const items = rows
      .filter((row) => row.description.trim())
      .map((row) => ({
        description: row.description.trim(),
        quantity: num(row.quantity) || 1,
        unit: row.unit.trim() || null,
        code: row.code.trim() || null,
        unitPrice: num(row.unitPrice),
        vatRate: !vatPayer || row.vatRate === '' ? null : num(row.vatRate),
        discountPercent: Math.min(100, Math.max(0, num(row.discount)))
      }));
    if (items.length === 0) return setError(t('errors.items_required'));
    for (const [value, max] of [
      [variableSymbol, 10],
      [specificSymbol, 10],
      [constantSymbol, 4]
    ] as const) {
      if (value.trim() && !new RegExp(`^\\d{1,${max}}$`).test(value.trim())) return setError(t('errors.symbol_invalid'));
    }

    if (issuedEdit && !editReason.trim()) return setError(t('errors.reason_required'));

    const input: InvoiceDraftInput = {
          customer: !customer ? null : customer.kind === 'contact' ? { kind: 'contact', id: customer.id } : { kind: 'ares', ares: customer.ares },
          documentType,
          issueDate,
          dueDate,
          // Hidden DUZP: a new document gets none, an edit keeps what is stored.
          taxableSupplyDate: vatPayer && !isQuote ? taxableSupplyDate : editing ? undefined : '',
          currency,
          exchangeRate: currency !== home && Number(exchangeRate.replace(',', '.')) > 0 ? String(quoted(Number(exchangeRate.replace(',', '.')))) : '',
          bankAccountId,
          paymentMethod,
          paymentMethodLabel,
          paymentInstructions,
          variableSymbol,
          constantSymbol,
          specificSymbol,
          orderNumber,
          buyerContactPerson,
          language,
          reverseCharge: vatPayer && reverseCharge,
          reverseChargeCode: domesticReverseCharge && isReverseChargeCode(reverseChargeCode) ? reverseChargeCode : null,
          noteAbove,
          noteBelow,
          internalNote,
          issuePlace,
          issuedByName,
          customFields,
          // A paid document keeps its payment; the backend moves it to a changed total.
          // Editing a draft sends 0 when the field is cleared, so a wrong prepaid amount can be removed.
          amountPaid: issuedEdit ? undefined : editing ? (paidAmount ?? 0) : paidAmount,
          items,
          prefilledByAi,
          templateId: mode.kind === 'create' ? mode.templateId : null
    };

    // Offline, or the customer itself still waits in the queue: a new draft goes into the
    // offline queue. Numbering, issuing and edits need the server, so they wait for a connection.
    const queuedCustomer = customer?.kind === 'contact' && customer.id.startsWith(OFFLINE_CONTACT_PREFIX);
    // Category "amounts": the server keeps no paid sum of a sealed document; it is marked paid afterwards instead.
    if (sealsAmountsNow && !issuedEdit && paidAmount) return setError(tVault('amountsPartlyPaid'));
    const canQueue = mode.kind === 'create' && !issue && Boolean(offline.scope);
    // "Důvěrný režim": the texts are encrypted here, so the server (and the offline queue) only ever get envelopes.
    const sealedInput = async (): Promise<InvoiceDraftInput | null> => {
      let out = input;
      if (sealing || sealsAmountsNow) {
        const key = await confidential!.getKey();
        if (!key) return null;
        // One document key for the texts and the amounts, so a client link opens both.
        const docKey = await documentKeyFor(key, confidential!.keySource);
        if (sealing) out = await sealDraft(key, out, docKey);
        // The server keeps no plain paid sum of a sealed document (checked above, so this is 0 or untouched).
        if (sealsAmountsNow) out = await sealAmounts(docKey, { ...out, amountPaid: out.amountPaid === undefined ? undefined : 0 }, { reverseCharge: out.reverseCharge });
        // Sealing an issued document that was partly paid in plain: the received sum goes along as one sealed payment.
        if (sealsAmountsNow && !confidential!.amountsSealed && issuedEdit && mode.kind === 'edit' && (mode.amountPaid ?? 0) > 0) {
          const encPaid = await sealCarriedPayment(docKey, { amount: mode.amountPaid!, fee: mode.paymentFee ?? 0, receivedHome: mode.receivedHome ?? null, full: false }, 0);
          if (encPaid) out = { ...out, encPaid };
        }
      }
      // Encrypted contacts: the document's contact person, and a register pick saved as a new contact.
      if (sealsBuyer) {
        const key = await vaultState.requestUnlock();
        if (!key) return null;
        out = await sealBuyer(key, out);
      }
      return out;
    };
    const queue = async () => {
      const payload = await sealedInput();
      if (!payload) return setSavingIntent(null);
      const name = customer ? (customer.kind === 'contact' ? customer.contact.legalName : customer.ares.legalName) : tOffline('noCustomer');
      await queueOffline({ kind: 'invoice', scope: offline.scope!, label: sealing ? name : `${name} – ${items[0]?.description ?? ''}`, payload });
      setSavingIntent(null);
      draft.clear();
      toast({ text: tOffline('invoiceQueued'), tone: 'ok' });
      offline.sync();
      // The invoice list is not kept offline; the dashboard is.
      router.push(navigator.onLine ? '/invoices' : '/dashboard');
    };
    if (!navigator.onLine || queuedCustomer) {
      if (!canQueue) {
        return setError(
          !issue
            ? tOffline('editNeedsConnection')
            : queuedCustomer && navigator.onLine
              ? tOffline('issueNeedsSyncedCustomer')
              : tOffline('issueNeedsConnection')
        );
      }
      setSavingIntent('draft');
      startSaving(queue);
      return;
    }

    setSavingIntent(issue ? 'issue' : 'draft');
    startSaving(async () => {
      let result: Awaited<ReturnType<typeof saveInvoice>>;
      let payload: InvoiceDraftInput | null;
      try {
        payload = await sealedInput();
      } catch {
        setSavingIntent(null);
        return setError(tVault('sealFailed'));
      }
      // The unlock dialog was closed: nothing is saved, the form stays as it is.
      if (!payload) return setSavingIntent(null);
      try {
        result = await saveInvoice(payload, {
          editId: mode.kind === 'edit' ? mode.id : undefined,
          issue: issue && !issuedEdit,
          editReason: issuedEdit ? editReason.trim() : undefined
        });
      } catch {
        // The request itself failed (the connection dropped meanwhile): keep a new draft locally.
        if (canQueue) return queue();
        setSavingIntent(null);
        setError(navigator.onLine ? t('errors.save_failed') : tOffline('issueNeedsConnection'));
        return;
      }
      setSavingIntent(null);
      if (!result.ok) {
        setError(t.has(`errors.${result.error}`) ? t(`errors.${result.error}`) : t('errors.save_failed'));
        return;
      }
      // The opened copy of the encrypted texts is now stale for search and suggestions.
      invalidateSealedIndex();
      draft.clear();
      if (result.issueError) toast({ text: t('issueFailed', { reason: result.issueError }), tone: 'err' });
      else toast({ text: issue ? t('savedIssued') : editing ? t('savedChanges') : t('savedDraft'), tone: 'ok' });
      router.push(`/invoices/${result.id}`);
    });
  };

  const field = 'h-10 w-full rounded-lg border border-input bg-background px-3 text-sm max-sm:text-base outline-none focus:border-primary focus:ring-2 focus:ring-ring/30';
  const area = 'w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm max-sm:text-base outline-none focus:border-primary focus:ring-2 focus:ring-ring/30';
  const label = 'text-xs font-bold uppercase tracking-wider text-muted-foreground';
  const card = 'rounded-xl border border-border bg-card p-4';
  // A phone stacks an item's fields without the column header row, so each gets its own small label.
  const itemLabel = 'mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground md:hidden';
  // An issued document keeps its type (the number series belongs to it).
  const typeChoices =
    documentType === 'credit_note' || issuedEdit
      ? [documentType]
      : NEW_TYPES.filter((type) => type !== 'quote' || defaults.quotesEnabled || documentType === 'quote');
  // Desktop item grid: only the columns in use.
  const itemColumns = [
    'minmax(0,1fr)',
    shown.itemCode && '6rem',
    '4rem',
    shown.unit && '4.5rem',
    '6.5rem',
    shown.discount && '4rem',
    vatPayer && '5rem',
    '6.5rem',
    '4.5rem'
  ]
    .filter(Boolean)
    .join(' ');
  const gridStyle = { '--item-cols': itemColumns } as React.CSSProperties;
  const gridCols = 'md:[grid-template-columns:var(--item-cols)]';
  const chip = (f: OptionalField, text?: string) =>
    !shown[f] && (
      <button
        key={f}
        type="button"
        onClick={() => reveal(f)}
        className="inline-flex items-center gap-1 rounded-full border border-dashed border-border px-2.5 py-1 text-xs font-semibold text-muted-foreground transition-colors hover:border-primary hover:text-primary"
      >
        <Plus className="h-3 w-3" />
        {text ?? t(`fields.${f}`)}
      </button>
    );
  const docDetailsShown = shown.orderNumber || shown.issuePlace || shown.issuedBy || shown.customFields;

  const finderEntries = useMemo<FinderEntry[]>(() => {
    const sec = {
      type: t('type.label'),
      customer: t('customer.title'),
      items: t('items.title'),
      details: t('details.title'),
      notes: t('notes.title'),
      dates: t('dates.title'),
      payment: t('payment.title'),
      settings: t('settings.title')
    };
    const list: [string, string, string, boolean?][] = [
      ['documentType', t('type.label'), sec.type, documentType !== 'credit_note'],
      ['customer', t('customer.title'), sec.customer],
      ['items', t('items.description'), sec.items],
      ['itemCode', t('fields.itemCode'), sec.items],
      ['unit', t('items.unit'), sec.items],
      ['discount', t('items.discount'), sec.items],
      ['vatRate', t('items.vat'), sec.items, vatPayer],
      ['orderNumber', tDoc('fields.orderNumber'), sec.details],
      ['issuePlace', t('fields.issuePlace'), sec.details],
      ['issuedBy', t('fields.issuedBy'), sec.details],
      ['customFields', t('fields.customFields'), sec.details],
      ['noteBelow', t('notes.below'), sec.notes],
      ['noteAbove', t('notes.above'), sec.notes],
      ['internalNote', t('notes.internal'), sec.notes],
      ['issueDate', t('dates.issue'), sec.dates],
      ['taxableSupplyDate', t('dates.taxableSupply'), sec.dates, vatPayer && !isQuote],
      ['dueDate', isQuote ? t('dates.validUntil') : t('dates.due'), sec.dates],
      ['paymentMethod', tDoc('fields.paymentMethod'), sec.payment],
      ['currency', t('dates.currency'), sec.payment],
      ['exchangeRate', t('payment.exchangeRate', { pair: home === 'EUR' ? `${currency}/EUR` : `${home}/${currency}` }), sec.payment, currency !== home],
      ['bankAccount', t('payment.bankAccount'), sec.payment, paymentMethod === 'bank_transfer' && defaults.bankAccounts.length > 0],
      ['variableSymbol', tDoc('fields.variableSymbol'), sec.payment],
      ['symbols', t('fields.symbols'), sec.payment],
      ['language', t('settings.language'), sec.settings],
      ['reverseCharge', t('settings.reverseCharge'), sec.settings, vatPayer]
    ];
    return list
      .filter(([, , , available]) => available !== false)
      .map(([id, entryLabel, section]) => ({ id, label: entryLabel, section, keywords: FIELD_KEYWORDS[id] }));
  }, [t, tDoc, documentType, vatPayer, isQuote, currency, paymentMethod, defaults.bankAccounts.length]);

  const requiredState = [
    { id: 'customer', label: t('customer.title'), done: Boolean(customer) },
    { id: 'items', label: t('items.title'), done: rows.some((row) => row.description.trim()) },
    { id: 'issueDate', label: t('dates.issue'), done: /^\d{4}-\d{2}-\d{2}$/.test(issueDate) },
    { id: 'dueDate', label: t('dates.due'), done: /^\d{4}-\d{2}-\d{2}$/.test(dueDate) }
  ];

  /** Makes a field visible before the finder jumps to it. */
  const showField = (id: string) => {
    if (OPTIONAL_FIELDS.has(id)) reveal(id as OptionalField);
    if (id === 'reverseCharge') setReverseChargeOpened(true);
    const section = FIELD_SECTION[id];
    if (section && collapsed.has(section)) setCollapsed(section);
  };

  const cancelHref = mode.kind === 'edit' ? `/invoices/${mode.id}` : '/invoices';

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
      <div className="min-w-0 space-y-4">
        <DraftNotice draft={draft} kind={editing ? 'edit' : 'invoice'} />
        <FieldFinder
          entries={finderEntries}
          onPick={showField}
          required={requiredState}
          labels={{
            placeholder: t('find.placeholder'),
            empty: t('find.empty'),
            required: (done, total) => t('find.required', { done, total }),
            allDone: t('find.allDone'),
            missing: t('find.missing')
          }}
          className="sticky top-14 z-20 -mx-1 bg-background/95 px-1 py-1.5 backdrop-blur xl:static xl:bg-transparent xl:p-0 xl:backdrop-blur-none"
        />
        {/* Document type */}
        <div data-field="documentType" role="radiogroup" aria-label={t('type.label')} className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-card p-1.5">
          {typeChoices.map((type) => (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={documentType === type}
              onClick={() => setDocumentType(type)}
              title={t(`type.hint.${type}`)}
              className={cn(
                'flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition-colors',
                documentType === type ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
              )}
            >
              {tDoc(`type.${type}`)}
            </button>
          ))}
        </div>
        {/* "Invoice" needs no explanation; the others differ from it in ways that matter. */}
        {documentType !== 'invoice' && <p className="-mt-2 px-1 text-xs text-muted-foreground">{t(`type.hint.${documentType}`)}</p>}

        {confidential && (
          <label className={cn('flex items-start gap-2.5 rounded-xl border p-3 text-sm', sealIt ? 'border-primary/30 bg-accent/40' : 'border-border bg-card')}>
            <input type="checkbox" checked={sealIt} onChange={(e) => setSealIt(e.target.checked)} className="mt-0.5 h-4 w-4 accent-primary" />
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 font-bold">
                <Lock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {tVault('sealToggle')}
              </span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{sealIt ? tVault(vaultCopyKey('sealOnHint', sellerCountry)) : tVault('sealOffHint')}</span>
            </span>
          </label>
        )}

        {/* AI pre-fill */}
        {!editing && (
          <div>
            {/* Two pre-fill options side by side; the open one expands full width below. */}
            {/* The heading wraps the toggle (not the other way round), so heading navigation lands on a named, operable control. */}
            <div className="grid grid-cols-2 gap-2">
              <h2 className="min-w-0">
                <button
                  type="button"
                  onClick={() => { setAiOpen((v) => !v); setCopyOpen(false); }}
                  aria-expanded={aiOpen}
                  className={cn(
                    'flex h-full w-full min-w-0 items-center gap-1.5 rounded-xl border p-3 text-left transition-colors',
                    aiOpen ? 'border-primary/30 bg-accent/40' : 'border-border bg-card hover:bg-secondary',
                  )}
                >
                  <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-sm font-bold">
                    <span className="sm:hidden">{t('ai.short')}</span>
                    <span className="hidden sm:inline">{t('ai.title')}</span>
                  </span>
                  <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', aiOpen && 'rotate-180')} />
                </button>
              </h2>
              <h2 className="min-w-0">
                <button
                  type="button"
                  onClick={() => { setCopyOpen((v) => !v); setAiOpen(false); }}
                  aria-expanded={copyOpen}
                  className={cn(
                    'flex h-full w-full min-w-0 items-center gap-1.5 rounded-xl border p-3 text-left transition-colors',
                    copyOpen ? 'border-primary/30 bg-accent/40' : 'border-border bg-card hover:bg-secondary',
                  )}
                >
                  <Copy className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-sm font-bold">
                    <span className="sm:hidden">{t('copy.short')}</span>
                    <span className="hidden sm:inline">{t('copy.title')}</span>
                  </span>
                  <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', copyOpen && 'rotate-180')} />
                </button>
              </h2>
            </div>
            {copyOpen && (
              <section className="mt-2 rounded-xl border border-border bg-card p-4">
                {offline.online ? <CopyFromInvoicePanel /> : <p className="text-sm text-muted-foreground">{tOffline('copyNeedsConnection')}</p>}
              </section>
            )}
            {aiOpen && (
              <section className="mt-2 rounded-xl border border-primary/30 bg-accent/40 p-4">
                {
              (aiUsable ? (
                <>
                  {sealing && (
                    <label className="mb-2 flex items-start gap-2 text-sm">
                      <input type="checkbox" className="mt-0.5" checked={aiConsent} onChange={(event) => setAiConsent(event.target.checked)} />
                      <span>
                        <span className="flex items-start gap-1.5 font-medium">
                          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          {tVault('aiConsent')}
                        </span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">{tVault('aiConsentHint')}</span>
                      </span>
                    </label>
                  )}
                  <textarea
                    value={aiText}
                    onChange={(event) => setAiText(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && aiText.trim()) runAi();
                    }}
                    rows={2}
                    placeholder={aiExample ? t('ai.placeholderGeneric', { ...aiExample }) : t('ai.placeholder')}
                    className={area}
                  />
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => runAi()}
                      disabled={aiBusy || aiText.trim().length < 3 || !offline.online || (sealing && !aiConsent)}
                      // Tinted, not solid: "Save and issue" stays the one solid button on the form.
                      className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-2 text-sm font-bold text-primary transition-colors hover:bg-primary/15 disabled:opacity-50"
                    >
                      {aiBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                      {aiBusy ? t('ai.working') : t('ai.run')}
                    </button>
                    {/* Dictation and voice notes leave the browser before any consent, so not while encrypting. */}
                    {sealing ? null : voiceOffline ? (
                      <VoiceNoteRecorder />
                    ) : (
                      <DictationButton
                        base={aiText}
                        autoStart={dictateNow && offline.online}
                        disabled={aiBusy || !offline.online}
                        onText={setAiText}
                        onDone={(text) => {
                          setDictateNow(false);
                          if (text.length >= 3) runAi(text);
                        }}
                      />
                    )}
                    {/* The CZ / SK hint names ARES and CZK; other countries get one without them. */}
                    <InfoHint hint={aiExample ? t('ai.hintGeneric', { ...aiExample }) : t('ai.hint')} rowClassName="text-xs text-muted-foreground">
                      <span>{ai?.mode === 'own' ? t('ai.usingOwn') : t('ai.usingPlatform')}</span>
                    </InfoHint>
                  </div>
                  {!offline.online && !aiError && (
                    <p className="mt-2 text-xs text-muted-foreground">{tOffline(voiceOffline ? 'voiceHint' : 'aiNeedsConnection')}</p>
                  )}
                  {aiError && (
                    <Banner tone="err" className="mt-2">
                      {aiError}
                    </Banner>
                  )}
                  {aiNote && <p className="mt-2 text-sm font-medium text-primary">{aiNote}</p>}
                </>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">
                  {t('ai.unavailable')}{' '}
                  <Link href="/settings/ai" className="font-semibold text-foreground underline underline-offset-2">
                    {t('ai.setup')}
                  </Link>
                </p>
              ))}
              </section>
            )}
          </div>
        )}

        {/* Customer */}
        <section data-field="customer" className={card}>
          <InfoHint
            hint={
              <>
                <p>{t(legacySeller ? 'customer.hint' : 'customer.hintGeneric')}</p>
                {!issuedEdit && <p className="mt-1">{t('customer.draftWithout')}</p>}
              </>
            }
          >
            <h2 className={label}>{t('customer.title')}</h2>
          </InfoHint>
          {customer ? (
            <div className="mt-3 flex items-start justify-between gap-3 rounded-lg bg-secondary p-3">
              <CustomerSummary customer={customer} idLabel={idLabel} />
              <button
                type="button"
                onClick={() => setCustomer(null)}
                aria-label={t('customer.change')}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-background"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}
          {customer && (
            <label data-field="buyerContactPerson" className="mt-3 block space-y-1.5">
              <span className="text-sm font-medium">{t('customer.contactPerson')}</span>
              <input maxLength={255} value={buyerContactPerson} onChange={(e) => setBuyerContactPerson(e.target.value)} className={field} />
            </label>
          )}
          {customer ? null : (
            <>
              {(starred.length > 0 || queuedContacts.length > 0) && (
                <div className="mt-3 flex flex-wrap gap-1.5" aria-label={t('customer.starred')}>
                  {[...queuedContacts, ...starred].map((contact) => (
                    <button
                      key={contact.id}
                      type="button"
                      onClick={() => chooseCustomer({ kind: 'contact', id: contact.id, contact })}
                      title={contact.id.startsWith(OFFLINE_CONTACT_PREFIX) ? tOffline('queuedContact') : undefined}
                      className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-secondary px-3 py-1.5 text-xs font-semibold transition-colors hover:border-primary hover:text-primary"
                    >
                      {contact.id.startsWith(OFFLINE_CONTACT_PREFIX) ? (
                        <CloudOff className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                      ) : (
                        <Star className="h-3.5 w-3.5 shrink-0 fill-warning text-warning" aria-hidden="true" />
                      )}
                      <ConfidentialText value={contact.legalName} className="truncate" />
                    </button>
                  ))}
                </div>
              )}
              {!offline.online && <p className="mt-3 text-xs text-muted-foreground">{tOffline('searchNeedsConnection')}</p>}
              <div className="mt-3 flex gap-2">
              <Typeahead<CustomerOption>
                className="min-w-0 flex-1"
                refreshKey={registry}
                value={customerQuery}
                onChange={setCustomerQuery}
                ariaLabel={t('customer.title')}
                placeholder={t(legacySeller ? 'customer.placeholder' : 'customer.placeholderGeneric')}
                emptyHint={t(legacySeller ? 'customer.empty' : 'customer.emptyGeneric')}
                fetchGroups={fetchCustomers}
                fetchMoreGroups={registryFetchers}
                moreLoadingHint={[t('customer.searchingRegisters'), tLookup('searchingSlovak')]}
                getKey={(o) => (o.kind === 'contact' ? `c-${o.contact.id}` : `a-${o.ares.addressCountry}-${o.ares.ico ||o.ares.dic || o.ares.regNumber || o.ares.legalName}`)}
                onPick={(o) => chooseCustomer(o.kind === 'contact' ? { kind: 'contact', id: o.contact.id, contact: o.contact } : o)}
                renderItem={(o) => {
                  const name = o.kind === 'contact' ? o.contact.legalName : o.ares.legalName;
                  const ico = o.kind === 'contact' ? o.contact.ico : o.ares.ico;
                  // Foreign register hits have no IČO – show their VAT / registration number instead.
                  const foreignId = o.kind === 'ares' && !o.ares.ico ? (o.ares.dic ?? o.ares.regNumber) : null;
                  const country = o.kind === 'contact' ? o.contact.addressCountry : o.ares.addressCountry;
                  const city = [o.kind === 'contact' ? o.contact.addressCity : o.ares.addressCity, country && country !== sellerCountry ? country : null]
                    .filter(Boolean)
                    .join(', ');
                  return (
                    <span className="flex items-center gap-2">
                      {o.kind === 'ares' ? (
                        <BadgeCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      ) : (
                        <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      )}
                      <ConfidentialText value={name} className="min-w-0 flex-1 truncate font-medium" />
                      <span className="shrink-0 text-xs text-muted-foreground">{[ico && `${idLabel('ico', country)} ${ico}`, foreignId, city].filter(Boolean).join(' · ')}</span>
                    </span>
                  );
                }}
              />
              <RegistryPicker value={registry} onChange={setRegistry} country={sellerCountry} />
              </div>
            </>
          )}
        </section>

        {/* Items */}
        <section className={card}>
          <InfoHint hint={t('items.hint')}>
            <h2 className={label}>{t('items.title')}</h2>
          </InfoHint>
          {vatPayer && !reverseCharge && (
            <label data-field="grossPrices" className="mt-2 inline-flex items-center gap-2 text-sm text-muted-foreground">
              <input type="checkbox" checked={grossPrices} onChange={(e) => setGrossPrices(e.target.checked)} className="h-4 w-4 accent-primary" />
              {t('items.grossPrices')}
            </label>
          )}
          <div
            style={gridStyle}
            className={cn('mt-3 hidden gap-2 px-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground md:grid', gridCols)}
          >
            <span>{t('items.description')}</span>
            {shown.itemCode && <span>{t('fields.itemCode')}</span>}
            <span className="text-right">{t('items.quantity')}</span>
            {shown.unit && <span>{t('items.unit')}</span>}
            <span className="text-right">{grossMode ? t('items.unitPriceGross') : t('items.unitPrice')}</span>
            {shown.discount && <span className="text-right">{t('items.discount')}</span>}
            {vatPayer && <span>{t('items.vat')}</span>}
            <span className="text-right">{grossMode ? t('items.lineTotalGross') : t('items.lineTotal')}</span>
            <span />
          </div>
          <datalist id="invoice-units">
            {UNITS.map((unit) => (
              <option key={unit} value={unit} />
            ))}
          </datalist>
          <div data-field="items" className="mt-2 space-y-2">
            {rows.map((row) => (
              <div key={row.key} style={gridStyle} className={cn('grid grid-cols-3 gap-2 rounded-lg border border-border p-2 md:border-0 md:p-0', gridCols)}>
                <Typeahead<ItemSuggestion>
                  className="col-span-3 md:col-span-1"
                  value={row.description}
                  onChange={(description) => updateRow(row.key, { description })}
                  ariaLabel={t('items.description')}
                  placeholder={t('items.description')}
                  fetchGroups={async (q) => [{ items: await itemSuggestionsFor(q) }]}
                  getKey={(s) => s.description}
                  onPick={(s) =>
                    updateRow(row.key, {
                      description: s.description,
                      unitPrice: String(s.unitPrice),
                      vatRate: vatPayer ? (s.vatRate == null ? defaultVat : String(s.vatRate)) : ''
                    })
                  }
                  renderItem={(s) => (
                    <span className="flex items-center justify-between gap-3">
                      <span className="truncate">{s.description}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{money.format(s.unitPrice)}</span>
                    </span>
                  )}
                />
                {shown.itemCode && (
                  <label className="min-w-0">
                    <span className={itemLabel}>{t('fields.itemCode')}</span>
                    <input
                      data-field="itemCode"
                      aria-label={t('fields.itemCode')}
                      placeholder={t('fields.itemCodePlaceholder')}
                      value={row.code}
                      maxLength={32}
                      onChange={(event) => updateRow(row.key, { code: event.target.value })}
                      className={cn(field, 'px-2')}
                    />
                  </label>
                )}
                <label className="min-w-0">
                  <span className={itemLabel}>{t('items.quantity')}</span>
                  <input
                    inputMode="decimal"
                    aria-label={t('items.quantity')}
                    value={row.quantity}
                    onChange={(event) => updateRow(row.key, { quantity: event.target.value })}
                    className={cn(field, 'px-2 text-right')}
                  />
                </label>
                {shown.unit && (
                  <label className="min-w-0">
                    <span className={itemLabel}>{t('items.unit')}</span>
                    <input
                      data-field="unit"
                      list="invoice-units"
                      aria-label={t('items.unit')}
                      placeholder={t('items.unitPlaceholder')}
                      value={row.unit}
                      maxLength={16}
                      onChange={(event) => updateRow(row.key, { unit: event.target.value })}
                      className={cn(field, 'px-2')}
                    />
                  </label>
                )}
                <label className="min-w-0">
                  <span className={itemLabel}>{grossMode ? t('items.unitPriceGross') : t('items.unitPrice')}</span>
                  <input
                    inputMode="decimal"
                    aria-label={grossMode ? t('items.unitPriceGross') : t('items.unitPrice')}
                    placeholder="0"
                    value={grossMode ? (row.gross ?? grossOf(row.unitPrice, grossRate(row))) : row.unitPrice}
                    onChange={(event) =>
                      grossMode
                        ? updateRow(row.key, { gross: event.target.value, unitPrice: netOf(event.target.value, grossRate(row)) })
                        : updateRow(row.key, { unitPrice: event.target.value })
                    }
                    className={cn(field, 'px-2 text-right')}
                  />
                </label>
                {shown.discount && (
                  <label className="min-w-0">
                    <span className={itemLabel}>{t('items.discount')}</span>
                    <span className="relative block">
                      <input
                        data-field="discount"
                        inputMode="decimal"
                        aria-label={t('items.discount')}
                        placeholder="0"
                        value={row.discount}
                        onChange={(event) => updateRow(row.key, { discount: event.target.value })}
                        className={cn(field, 'pl-2 pr-5 text-right')}
                      />
                      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">%</span>
                    </span>
                  </label>
                )}
                {vatPayer && (
                  <label className="min-w-0">
                    <span className={itemLabel}>{t('items.vat')}</span>
                    <select
                      data-field="vatRate"
                      aria-label={t('items.vat')}
                      value={row.vatRate}
                      onChange={(event) => updateRow(row.key, { vatRate: event.target.value })}
                      className={cn(field, 'px-2')}
                    >
                      {/* A copied or older document keeps its own rate in the list. */}
                      {(!row.vatRate || vatRates.includes(row.vatRate) ? vatRates : [...vatRates, row.vatRate]).map((rate) => (
                        <option key={rate} value={rate}>
                          {rate} %
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <span className="flex h-10 items-center justify-end self-end text-sm font-semibold tabular-nums">{money.format(grossMode ? lineBase(row) * (1 + grossRate(row) / 100) : lineBase(row))}</span>
                <span className="flex items-center justify-end self-end">
                  <button
                    type="button"
                    onClick={() => duplicateRow(row.key)}
                    aria-label={t('items.duplicate')}
                    title={t('items.duplicate')}
                    className="inline-flex h-10 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRows((current) => (current.length > 1 ? current.filter((r) => r.key !== row.key) : current))}
                    aria-label={t('items.remove')}
                    title={t('items.remove')}
                    className="inline-flex h-10 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </span>
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setRows((current) => [...current, newRow(defaultVat)])}
              className="mr-2 inline-flex items-center gap-1.5 rounded-full border border-dashed border-border px-3 py-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"
            >
              <Plus className="h-4 w-4" />
              {t('items.add')}
            </button>
            {chip('itemCode')}
            {chip('unit', t('items.unit'))}
            {chip('discount', t('items.discount'))}
          </div>
        </section>

        {/* Document details: order number, place, issued by, custom header lines */}
        <section className={card}>
          <InfoHint hint={t('details.hint')}>
            <h2 className={label}>{t('details.title')}</h2>
          </InfoHint>
          {docDetailsShown && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {shown.orderNumber && (
                <label data-field="orderNumber" className="block space-y-1.5">
                  <span className="text-sm font-medium">{tDoc('fields.orderNumber')}</span>
                  <input maxLength={64} value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} className={field} />
                </label>
              )}
              {shown.issuePlace && (
                <label data-field="issuePlace" className="block space-y-1.5">
                  <span className="text-sm font-medium">{t('fields.issuePlace')}</span>
                  <input maxLength={100} value={issuePlace} onChange={(e) => setIssuePlace(e.target.value)} placeholder={t('fields.issuePlacePlaceholder')} className={field} />
                </label>
              )}
              {shown.issuedBy && (
                <label data-field="issuedBy" className="block space-y-1.5">
                  <span className="text-sm font-medium">{t('fields.issuedBy')}</span>
                  <input maxLength={100} value={issuedByName} onChange={(e) => setIssuedByName(e.target.value)} placeholder={t('fields.issuedByPlaceholder')} className={field} />
                </label>
              )}
              {shown.customFields && (
                <div data-field="customFields" className="space-y-2 sm:col-span-2">
                  <span className="text-sm font-medium">
                    <InfoHint hint={t('fields.customFieldsHint')}>{t('fields.customFields')}</InfoHint>
                  </span>
                  {customFields.map((f, i) => {
                    const key = fieldKey(f.label);
                    const numeric = Boolean(f.kind && f.kind !== 'text');
                    const value = numeric && key ? fieldVars[key] : undefined;
                    return (
                    <div key={i} className="space-y-1">
                    {/* Phones: the name gets its own line, value, type and the two icons share the next. */}
                    <div className="grid grid-cols-[minmax(0,1fr)_5.5rem_2.25rem_2.25rem] gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_5.5rem_2.25rem_2.25rem]">
                      <input
                        aria-label={t('fields.customLabel')}
                        placeholder={t('fields.customLabel')}
                        maxLength={40}
                        value={f.label}
                        onChange={(e) => setCustomFields((cur) => cur.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                        className={cn(field, 'col-span-4 sm:col-span-1')}
                      />
                      <input
                        aria-label={t('fields.customValue')}
                        placeholder={f.kind === 'formula' ? '{base} - {tax}' : t('fields.customValue')}
                        maxLength={200}
                        inputMode={f.kind === 'amount' || f.kind === 'percent' ? 'decimal' : undefined}
                        value={f.value}
                        onChange={(e) => setCustomFields((cur) => cur.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))}
                        className={cn(field, f.internal && 'border-dashed bg-warning/5')}
                      />
                      <select
                        aria-label={t('fields.customKind')}
                        value={f.kind ?? 'text'}
                        onChange={(e) => setCustomFields((cur) => cur.map((x, j) => (j === i ? { ...x, kind: e.target.value as CustomField['kind'] } : x)))}
                        className={cn(field, 'px-1.5')}
                      >
                        <option value="text">{t('fields.kindText')}</option>
                        <option value="amount">{currency}</option>
                        <option value="percent">%</option>
                        <option value="formula">{t('fields.kindFormula')}</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setCustomFields((cur) => cur.map((x, j) => (j === i ? { ...x, internal: !x.internal } : x)))}
                        aria-pressed={Boolean(f.internal)}
                        aria-label={t('fields.customInternal')}
                        title={f.internal ? t('fields.customInternalOn') : t('fields.customInternalOff')}
                        className={cn(
                          'inline-flex h-10 w-9 items-center justify-center rounded-lg hover:bg-secondary',
                          f.internal ? 'text-warning' : 'text-muted-foreground'
                        )}
                      >
                        {f.internal ? <Lock className="h-4 w-4" /> : <LockOpen className="h-4 w-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCustomFields((cur) => cur.filter((_, j) => j !== i))}
                        aria-label={t('items.remove')}
                        title={t('items.remove')}
                        className="inline-flex h-10 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    {numeric && f.value.trim() && (
                      <p className={cn('pl-1 text-xs tabular-nums', value === undefined ? 'text-destructive' : 'text-muted-foreground')}>
                        {value === undefined ? (
                          t('fields.formulaError')
                        ) : (
                          <>
                            = <span className="font-semibold text-foreground">{fieldMoney.format(value)}</span>
                            {key && (
                              <>
                                {' · '}
                                <code className="rounded bg-muted px-1">{`{${key}}`}</code>
                              </>
                            )}
                          </>
                        )}
                      </p>
                    )}
                    </div>
                    );
                  })}
                  <p className="text-xs leading-6 text-muted-foreground">
                    <InfoHint hint={t('fields.formulaHint')}>{t('fields.formulaVars')}</InfoHint>{' '}
                    {['base', 'vat', 'amount', 'paid', 'remaining', 'net', 'tax', 'social', 'health', 'insurance', ...companyNumberVars.map((v) => v.key)].map((k) => (
                      <code key={k} className="mr-1 rounded bg-muted px-1">{`{${k}}`}</code>
                    ))}
                  </p>
                  {customFields.length < 10 && (
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setCustomFields((cur) => [...cur, { label: '', value: '' }])}
                        className="text-sm font-semibold text-primary hover:underline"
                      >
                        + {t('fields.customAdd')}
                      </button>
                      <label className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                        <Wand2 className="h-4 w-4" />
                        <select
                          aria-label={t('fields.presets.title')}
                          value=""
                          onChange={(e) => e.target.value && addFieldPreset(e.target.value as FieldPresetKey)}
                          className="rounded-lg border border-border bg-background px-2 py-1 text-sm"
                        >
                          <option value="">{t('fields.presets.title')}</option>
                          {FIELD_PRESET_GROUPS.map((group) => (
                            <optgroup key={group.label} label={t(`fields.presets.groups.${group.label}`)}>
                              {group.keys.map((k) => (
                                <option key={k} value={k}>
                                  {t(`fields.presets.${k}`)}
                                </option>
                              ))}
                            </optgroup>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          {!(shown.orderNumber && shown.issuePlace && shown.issuedBy && shown.customFields) && (
            <div className={cn('flex flex-wrap gap-1.5', docDetailsShown ? 'mt-3' : 'mt-2')}>
              {chip('orderNumber', tDoc('fields.orderNumber'))}
              {chip('issuePlace')}
              {chip('issuedBy')}
              {chip('customFields')}
            </div>
          )}
        </section>

        {/* Notes */}
        <section className={card}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className={label}>{t('notes.title')}</h2>
            <InfoHint hint={t('notes.varsHint')}>
              <Link href="/settings/variables" className="text-xs font-semibold text-primary hover:underline">
                {t('notes.vars')}
              </Link>
            </InfoHint>
          </div>
          <label data-field="noteBelow" className="mt-3 block space-y-1.5">
            <span className="text-sm font-medium">{t('notes.below')}</span>
            <textarea rows={2} value={noteBelow} maxLength={2000} onChange={(e) => setNoteBelow(e.target.value)} placeholder={t('notes.belowPlaceholder')} className={area} />
            {notePreview(noteBelow)}
          </label>
          {(shown.noteAbove || shown.internalNote) && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {shown.noteAbove && (
                <label data-field="noteAbove" className="block space-y-1.5">
                  <span className="text-sm font-medium">{t('notes.above')}</span>
                  <textarea rows={2} value={noteAbove} maxLength={2000} onChange={(e) => setNoteAbove(e.target.value)} placeholder={t('notes.abovePlaceholder')} className={area} />
                  {notePreview(noteAbove)}
                </label>
              )}
              {shown.internalNote && (
                <label data-field="internalNote" className="block space-y-1.5">
                  <span className="text-sm font-medium">{t('notes.internal')}</span>
                  <textarea rows={2} value={internalNote} maxLength={2000} onChange={(e) => setInternalNote(e.target.value)} placeholder={t('notes.internalPlaceholder')} className={area} />
                </label>
              )}
            </div>
          )}
          {!(shown.noteAbove && shown.internalNote) && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {chip('noteAbove', t('notes.above'))}
              {chip('internalNote', t('notes.internal'))}
            </div>
          )}
        </section>

        <div className="flex justify-end">
          <Link href="/settings/invoices" className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground">
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {t('customize')}
          </Link>
        </div>
      </div>

      {/* Sidebar: dates, payment, settings, totals, save */}
      <aside className="grid gap-4 sm:grid-cols-2 xl:block xl:space-y-4 xl:sticky xl:top-20">
        <section className={cn(card, 'sm:col-span-2 xl:col-span-1')}>
          <h2>
            <button type="button" onClick={togglePreview} aria-expanded={previewOpen} className="flex w-full items-center gap-1.5 text-left">
              <span className={cn(label, 'flex-1')}>{t('preview.title')}</span>
              <ChevronDown className={cn('h-4 w-4 text-muted-foreground transition-transform', previewOpen && 'rotate-180')} aria-hidden="true" />
            </button>
          </h2>
          {previewOpen && (
            <div className="mt-3">
              <InvoicePreview
                title={tDoc(`type.${documentType}`)}
                customerLines={(() => {
                  const c = customer ? (customer.kind === 'contact' ? customer.contact : customer.ares) : null;
                  // Until an encrypted customer is opened, the preview shows only what is readable.
                  return c
                    ? [c.legalName, [c.ico && `${idLabel('ico', c.addressCountry)} ${c.ico}`, c.dic && `${idLabel('dic', c.addressCountry)} ${c.dic}`].filter(Boolean).join(' · '), [c.addressStreet, [c.addressPostalCode, c.addressCity].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter((line) => line && !line.includes('enc:v1:'))
                    : [];
                })()}
                dates={[
                  ...(issueDate ? ([[t('dates.issue'), new Intl.DateTimeFormat(locale).format(new Date(`${issueDate}T12:00:00`))]] as [string, string][]) : []),
                  ...(dueDate ? ([[t(isQuote ? 'dates.validUntil' : 'dates.due'), new Intl.DateTimeFormat(locale).format(new Date(`${dueDate}T12:00:00`))]] as [string, string][]) : [])
                ]}
                lines={rows
                  .filter((r) => r.description.trim() || r.unitPrice)
                  .map((r) => ({ key: r.key, description: r.description.trim() || '–', quantity: r.quantity, unit: r.unit, total: money.format(lineBase(r)) }))}
                totals={[
                  ...(vatPayer && !reverseCharge && totals.vat ? [{ label: t('totals.base'), value: money.format(totals.base) }, { label: t('totals.vat'), value: money.format(totals.vat) }] : []),
                  { label: t('totals.total'), value: money.format(totals.total), strong: true }
                ]}
                payment={[
                  paymentMethod === 'bank_transfer' && defaults.bankAccounts.find((a) => a.id === bankAccountId)?.line,
                  variableSymbol && `${tDoc('fields.variableSymbol')} ${variableSymbol}`
                ].filter((x): x is string => Boolean(x))}
                noteAbove={noteAbove.trim()}
                noteBelow={noteBelow.trim()}
                labels={{ customer: t('customer.title'), empty: t('preview.empty'), noCustomer: t('preview.noCustomer') }}
              />
            </div>
          )}
        </section>

        <Collapsible id="dates" title={t('dates.title')} collapsed={collapsed} onToggle={setCollapsed} className={card} labelClass={label}>
          <label data-field="issueDate" className="block space-y-1.5">
            <span className="text-sm font-medium">{t('dates.issue')}</span>
            <input type="date" value={issueDate} onChange={(event) => setIssueDate(event.target.value)} className={field} />
          </label>
          {vatPayer && !isQuote && shown.taxableSupplyDate && (
            <label data-field="taxableSupplyDate" className="block space-y-1.5">
              <InfoHint hint={t('dates.taxableSupplyHint')}>
                <span className="text-sm font-medium">{t('dates.taxableSupply')}</span>
              </InfoHint>
              <input type="date" value={taxableSupplyDate} onChange={(event) => setTaxableSupplyDate(event.target.value)} className={field} />
            </label>
          )}
          <div data-field="dueDate" className="space-y-1.5">
            <label htmlFor="due-date" className="text-sm font-medium">
              {isQuote ? t('dates.validUntil') : t('dates.due')}
            </label>
            <input id="due-date" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} className={field} />
            <div className="flex gap-1.5">
              {DUE_PRESETS.map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setDueDate(addDays(issueDate, days))}
                  className={cn(
                    'rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors',
                    dueDate === addDays(issueDate, days) ? 'border-primary bg-accent text-accent-foreground' : 'border-border text-muted-foreground hover:text-foreground'
                  )}
                >
                  {t('dates.days', { days })}
                </button>
              ))}
            </div>
            {/* Already paid in full (e.g. a draft from a PayPal payment): a weekend due date does not matter. */}
            {!paidInFull && /^\d{4}-\d{2}-\d{2}$/.test(dueDate) && !isCountryWorkingDay(localDay(dueDate), sellerCountry, sellerRegion) && (
              <p className="flex flex-wrap items-center gap-x-2 text-xs text-warning">
                {dueHoliday
                  ? t('dates.dueOnHoliday', { name: holidayName(dueHoliday) })
                  : t('dates.dueOnWeekend')}
                <button
                  type="button"
                  className="font-semibold underline underline-offset-2"
                  onClick={() => setDueDate(localIso(nextCountryWorkingDay(localDay(dueDate), sellerCountry, sellerRegion)))}
                >
                  {t('dates.shiftToWorkday')}
                </button>
              </p>
            )}
          </div>
          {vatPayer && !isQuote && !shown.taxableSupplyDate && (
            <div className="flex flex-wrap gap-1.5">{chip('taxableSupplyDate', t('dates.taxableSupply'))}</div>
          )}
        </Collapsible>

        <Collapsible id="payment" title={t('payment.title')} collapsed={collapsed} onToggle={setCollapsed} className={card} labelClass={label}>
          <div className="grid grid-cols-[1fr_6rem] gap-2">
            <label data-field="paymentMethod" className="block space-y-1.5">
              <span className="text-sm font-medium">{tDoc('fields.paymentMethod')}</span>
              <select value={paymentChoice} onChange={(e) => choosePayment(e.target.value)} className={field}>
                {PAYMENT_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {tDoc(`payment.${method}`)}
                  </option>
                ))}
                {(customMethods.length > 0 || paymentChoice === 'custom:') && (
                  <optgroup label={t('payment.customGroup')}>
                    {paymentChoice === 'custom:' && <option value="custom:">{paymentMethodLabel}</option>}
                    {customMethods.map((m) => (
                      <option key={m.id} value={`custom:${m.id}`}>
                        {m.label}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>
            <label data-field="currency" className="block space-y-1.5">
              <span className="text-sm font-medium">{t('dates.currency')}</span>
              <select value={currency} onChange={(event) => setCurrency(event.target.value)} className={field}>
                {currencies.map((c) => (
                  <option key={c} value={c}>
                    {currencyOptionLabel(c, locale)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {paymentMethodLabel && (
            <label data-field="paymentInstructions" className="block space-y-1.5">
              <span className="text-sm font-medium">{t('payment.instructions')}</span>
              <textarea
                rows={2}
                value={paymentInstructions}
                maxLength={500}
                onChange={(e) => setPaymentInstructions(e.target.value)}
                placeholder={t('payment.instructionsPlaceholder')}
                className={field}
              />
            </label>
          )}
          {currency !== home && (
            <div data-field="exchangeRate" className="space-y-1.5">
              <span className="text-sm font-medium">{t('payment.exchangeRate', { pair: home === 'EUR' ? `${currency}/EUR` : `${home}/${currency}` })}</span>
              <div className="flex gap-2">
                <input
                  inputMode="decimal"
                  value={exchangeRate}
                  onChange={(e) => setExchangeRate(e.target.value.replace(/[^\d.,]/g, ''))}
                  placeholder={t('payment.exchangeRateAuto', { source: rateSource })}
                  className={field}
                />
                <button
                  type="button"
                  disabled={loadingRate}
                  onClick={async () => {
                    setLoadingRate(true);
                    // The day the backend converts with at issue (the DUZP is only saved for a payer),
                    // so it recognises this as the official rate and labels it as such.
                    const rate = await fetchExchangeRate(currency, (vatPayer && !isQuote && taxableSupplyDate) || issueDate).catch(() => null);
                    setLoadingRate(false);
                    if (rate) setExchangeRate(String(Number(quoted(rate).toFixed(4))));
                    else toast({ text: t('payment.exchangeRateFailed', { source: rateSource }), tone: 'err' });
                  }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 text-sm font-semibold hover:border-primary disabled:opacity-60"
                >
                  {loadingRate && <Loader2 className="h-4 w-4 animate-spin" />}
                  {t('payment.exchangeRateLoad', { source: rateSource })}
                </button>
              </div>
              {Number(exchangeRate.replace(',', '.')) > 0 && (
                <p className="text-xs text-muted-foreground">
                  {t('payment.inCzk', {
                    amount: new Intl.NumberFormat(locale, { style: 'currency', currency: home }).format(
                      totals.total * quoted(Number(exchangeRate.replace(',', '.')))
                    )
                  })}
                </p>
              )}
            </div>
          )}
          {paymentMethod === 'bank_transfer' && defaults.bankAccounts.length > 0 && (
            <label data-field="bankAccount" className="block space-y-1.5">
              <span className="text-sm font-medium">{t('payment.bankAccount')}</span>
              <select value={bankAccountId} onChange={(e) => setBankAccountId(e.target.value)} className={field}>
                <option value="">
                  {t('payment.bankAccountAuto', {
                    account:
                      (defaults.bankAccounts.find((a) => a.currency === currency)?.label ?? defaults.primaryAccount) || t('payment.bankAccountPrimary')
                  })}
                </option>
                {defaults.bankAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label} · {a.line}
                  </option>
                ))}
              </select>
            </label>
          )}
          {/* Without extra accounts there is nothing to pick, but the account
              still belongs here: show the one that gets printed (and QR-coded),
              or say plainly that none is set yet. */}
          {paymentMethod === 'bank_transfer' && defaults.bankAccounts.length === 0 && (
            <div data-field="bankAccount" className="space-y-1.5">
              <span className="text-sm font-medium">{t('payment.bankAccount')}</span>
              {defaults.primaryAccount ? (
                <p className="flex items-center justify-between gap-2 rounded-lg border border-border bg-secondary/40 px-3 py-2 text-sm">
                  <span className="min-w-0 truncate font-medium tabular-nums">{defaults.primaryAccount}</span>
                  <Link href="/settings/company" className="shrink-0 text-xs font-semibold text-primary hover:underline">
                    {t('payment.bankAccountManage')}
                  </Link>
                </p>
              ) : (
                <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
                  {t('payment.bankAccountMissing')}{' '}
                  <Link href="/settings/company" className="font-semibold text-primary hover:underline">
                    {t('payment.bankAccountAdd')}
                  </Link>
                </p>
              )}
            </div>
          )}
          {paymentMethod === 'bank_transfer' && defaults.bankAccounts.length > 0 && (
            <Link href="/settings/company" className="-mt-1 inline-block text-xs font-semibold text-primary hover:underline">
              {t('payment.bankAccountManage')}
            </Link>
          )}
          <label data-field="variableSymbol" className="block space-y-1.5">
            <span className="text-sm font-medium">{tDoc('fields.variableSymbol')}</span>
            <input
              inputMode="numeric"
              maxLength={10}
              value={variableSymbol}
              onChange={(e) => setVariableSymbol(e.target.value.replace(/\D/g, ''))}
              placeholder={t('payment.vsAuto')}
              className={field}
            />
          </label>
          {shown.symbols ? (
            <div className="grid grid-cols-2 gap-2">
              <label data-field="symbols" className="block space-y-1.5">
                <span className="text-sm font-medium">{t('payment.ks')}</span>
                <input inputMode="numeric" maxLength={4} value={constantSymbol} onChange={(e) => setConstantSymbol(e.target.value.replace(/\D/g, ''))} className={field} />
              </label>
              <label className="block space-y-1.5">
                <span className="text-sm font-medium">{t('payment.ss')}</span>
                <input inputMode="numeric" maxLength={10} value={specificSymbol} onChange={(e) => setSpecificSymbol(e.target.value.replace(/\D/g, ''))} className={field} />
              </label>
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">{chip('symbols')}</div>
          )}
        </Collapsible>

        <Collapsible id="settings" title={t('settings.title')} collapsed={collapsed} onToggle={setCollapsed} className={card} labelClass={label}>
          {shown.language ? (
            <label data-field="language" className="block space-y-1.5">
              <span className="text-sm font-medium">{t('settings.language')}</span>
              <select value={language} onChange={(e) => setLanguage(e.target.value as DocLanguage)} className={field}>
                {DOCUMENT_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {docLanguageLabel(lang, (l) => t(`settings.languages.${l}`))}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="flex flex-wrap gap-1.5">{chip('language', t('settings.language'))}</div>
          )}
          {reverseChargeOffered && !showReverseCharge && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setReverseChargeOpened(true)}
                className="inline-flex items-center gap-1 rounded-full border border-dashed border-border px-2.5 py-1 text-xs font-semibold text-muted-foreground transition-colors hover:border-primary hover:text-primary"
              >
                <Plus className="h-3 w-3" />
                {t('settings.reverseCharge')}
              </button>
            </div>
          )}
          {reverseChargeOffered && showReverseCharge && (
            <label data-field="reverseCharge" className="flex items-start gap-2.5 text-sm">
              <input type="checkbox" checked={reverseCharge} onChange={(e) => setReverseCharge(e.target.checked)} className="mt-0.5 h-4 w-4 accent-primary" />
              <InfoHint hint={t('settings.reverseChargeHint')}>
                <span className="font-medium">{t('settings.reverseCharge')}</span>
              </InfoHint>
            </label>
          )}
          {domesticReverseCharge && (
            <label data-field="reverseChargeCode" className="block space-y-1.5">
              <InfoHint hint={t('settings.reverseChargeCodeHint')}>
                <span className="text-sm font-medium">{t('settings.reverseChargeCode')}</span>
              </InfoHint>
              <select value={reverseChargeCode} onChange={(e) => setReverseChargeCode(e.target.value)} className={field}>
                <option value="">{t('settings.reverseChargeCodeNone')}</option>
                {REVERSE_CHARGE_CODE_VALUES.map((code) => (
                  <option key={code} value={code}>
                    {code} – {t(`settings.reverseChargeCodes.${code}`)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </Collapsible>

        <section className={card}>
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between text-muted-foreground">
              <dt>{t('totals.base')}</dt>
              <dd className="tabular-nums">{money.format(totals.base)}</dd>
            </div>
            {vatPayer &&
              !reverseCharge &&
              totals.byRate.map(([rate, bucket]) => (
                <div key={rate} className="flex justify-between text-muted-foreground">
                  <dt>{tDoc('vatAt', { rate })}</dt>
                  <dd className="tabular-nums">{money.format(bucket.vat)}</dd>
                </div>
              ))}
            {vatPayer && reverseCharge && <p className="text-xs text-muted-foreground">{tDoc('reverseChargeNote')}</p>}
            <div className="flex justify-between border-t border-border pt-2 text-lg font-extrabold">
              <dt>{t('totals.total')}</dt>
              <dd className="tabular-nums">{money.format(totals.total)}</dd>
            </div>
            {!isQuote && !paidOpen && !paidValue && (
              <button type="button" onClick={() => setPaidOpen(true)} className="pt-1 text-xs font-semibold text-primary hover:underline">
                + {t('totals.alreadyPaidAdd')}
              </button>
            )}
            {!isQuote && (paidOpen || paidValue) && (
              <div className="flex items-center justify-between gap-2 pt-1 text-sm">
                <dt className="text-muted-foreground">
                  <InfoHint hint={t('totals.alreadyPaidHint')}>{t('totals.alreadyPaid')}</InfoHint>
                </dt>
                <dd className="flex items-center gap-1">
                  <input
                    className="h-8 w-24 rounded-md border border-border bg-background px-2 text-right tabular-nums"
                    inputMode="decimal"
                    placeholder="0"
                    value={paidValue}
                    onChange={(e) => setPaidValue(e.target.value.replace(/[^\d.,]/g, ''))}
                  />
                  <select className="h-8 rounded-md border border-border bg-background px-1" value={paidUnit} onChange={(e) => setPaidUnit(e.target.value as 'amount' | 'percent')}>
                    <option value="amount">{currency}</option>
                    <option value="percent">%</option>
                  </select>
                </dd>
              </div>
            )}
            {!isQuote && (paidOpen || paidValue) && !paidInFull && (
              <button
                type="button"
                onClick={() => {
                  setPaidUnit('percent');
                  setPaidValue('100');
                }}
                className="ml-auto block text-xs font-semibold text-primary hover:underline"
              >
                {t('totals.paidInFull')}
              </button>
            )}
            {paidInFull ? (
              <p className="text-xs font-semibold text-success">{t('totals.paidFullNote')}</p>
            ) : paidAmount ? (
              <div className="flex justify-between text-sm">
                <dt className="text-muted-foreground">{t('totals.remaining')}</dt>
                <dd className="font-semibold tabular-nums">{money.format(Math.max(0, totals.total - paidAmount))}</dd>
              </div>
            ) : null}
          </dl>
          {/* The same "what you keep" estimate as on the issued document, already while writing it. */}
          {home === 'CZK' && !isQuote && documentType !== 'credit_note' && totals.base > 0 && (
            <div className="mt-3">
              <NetEstimate base={totals.base} currency={currency} czkRate={currency === home ? 1 : Number(exchangeRate.replace(',', '.')) || 0} />
            </div>
          )}

          {error && (
            <div ref={errorRef} tabIndex={-1} className="mt-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Banner tone="err">{error}</Banner>
            </div>
          )}

          {issuedEdit && (
            <label className="mt-4 block space-y-1.5">
              <InfoHint hint={t('editReason.hint')}>
                <span className={label}>{t('editReason.label')}</span>
              </InfoHint>
              <textarea
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                rows={3}
                maxLength={1000}
                required
                placeholder={t('editReason.placeholder')}
                className={area}
              />
            </label>
          )}

          {/* On phones the same actions sit in the bar pinned above the tab bar. */}
          <div className="mt-4 hidden space-y-2 md:block">
            {!issuedEdit && (
            <button
              type="button"
              onClick={() => submit(true)}
              disabled={saving || !offline.online}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-6 py-2.5 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {savingIntent === 'issue' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileCheck2 className="h-4 w-4" />}
              {isQuote ? t('saveIssueQuote') : t('saveIssue')}
            </button>
            )}
            <button
              type="button"
              onClick={() => submit(false)}
              disabled={saving}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-border bg-background px-6 py-2.5 text-sm font-bold transition-colors hover:border-primary hover:text-primary disabled:opacity-60"
            >
              {savingIntent === 'draft' && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing ? t('saveChanges') : t('save')}
            </button>
            <Link
              href={cancelHref}
              className="block rounded-full px-4 py-2 text-center text-sm font-semibold text-muted-foreground hover:text-foreground"
            >
              {t('cancel')}
            </Link>
          </div>
          {!(issuedEdit && offline.online) && (
            <p className="mt-1 text-center text-xs text-muted-foreground">{offline.online ? t('saveNote') : tOffline('formNote')}</p>
          )}
        </section>
      </aside>

      <MobileActionBar
        more={
          <>
            {!issuedEdit && (
              <button type="button" onClick={() => submit(false)} disabled={saving} className={actionBarItem}>
                {savingIntent === 'draft' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {editing ? t('saveChanges') : t('save')}
              </button>
            )}
            <Link href={cancelHref} className={actionBarItem}>
              <X className="h-4 w-4" />
              {t('cancel')}
            </Link>
          </>
        }
      >
        {issuedEdit ? (
          <button type="button" onClick={() => submit(false)} disabled={saving} className={cn(buttonClass.primary, 'h-10')}>
            {savingIntent === 'draft' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {t('saveChanges')}
          </button>
        ) : (
          <button type="button" onClick={() => submit(true)} disabled={saving || !offline.online} className={cn(buttonClass.primary, 'h-10')}>
            {savingIntent === 'issue' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileCheck2 className="h-4 w-4" />}
            {isQuote ? t('saveIssueQuote') : t('saveIssue')}
          </button>
        )}
      </MobileActionBar>
    </div>
  );
}

const COLLAPSED_KEY = 'invoiceForm.collapsed';

/** Sidebar sections the person folded away, remembered per browser. */
function useCollapsedSections(): [Set<string>, (id: string) => void] {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    try {
      const stored = JSON.parse(window.localStorage.getItem(COLLAPSED_KEY) ?? '[]');
      if (Array.isArray(stored)) setCollapsed(new Set(stored.filter((x) => typeof x === 'string')));
    } catch {
      // storage unavailable – start expanded
    }
  }, []);
  const toggle = (id: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        window.localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]));
      } catch {
        // not persisted; fine
      }
      return next;
    });
  return [collapsed, toggle];
}

function Collapsible({
  id,
  title,
  collapsed,
  onToggle,
  className,
  labelClass,
  children
}: {
  id: string;
  title: string;
  collapsed: Set<string>;
  onToggle: (id: string) => void;
  className: string;
  labelClass: string;
  children: ReactNode;
}) {
  const open = !collapsed.has(id);
  return (
    <section className={cn(className, 'space-y-3')}>
      <h2>
        <button type="button" onClick={() => onToggle(id)} aria-expanded={open} className="flex w-full items-center gap-1.5 text-left">
          <span className={cn(labelClass, 'flex-1')}>{title}</span>
          <ChevronDown className={cn('h-4 w-4 text-muted-foreground transition-transform', open && 'rotate-180')} aria-hidden="true" />
        </button>
      </h2>
      {open && children}
    </section>
  );
}

function CustomerSummary({ customer, idLabel }: { customer: SelectedCustomer; idLabel: (column: 'ico' | 'dic', country?: string | null) => string }) {
  const t = useTranslations('invoiceForm.customer');
  const c = customer.kind === 'contact' ? customer.contact : customer.ares;
  const address = [c.addressStreet, [c.addressPostalCode, c.addressCity].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return (
    <div className="min-w-0 text-sm">
      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 break-words font-bold">
        <ConfidentialText value={c.legalName} className="min-w-0 break-words" />
        {/* The card's (i) already says register hits get saved to contacts; the badge keeps it as a tooltip. */}
        {customer.kind === 'ares' && (
          <span title={t('aresWillSave')} className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-accent-foreground">
            <BadgeCheck className="h-3 w-3" /> {t('aresBadge')}
          </span>
        )}
      </p>
      <p className="text-muted-foreground">{[c.ico && `${idLabel('ico', c.addressCountry)} ${c.ico}`, c.dic && `${idLabel('dic', c.addressCountry)} ${c.dic}`].filter(Boolean).join(' · ')}</p>
      {address && !isSealed(c.addressStreet) && !isSealed(c.addressCity) && <p className="text-muted-foreground">{address}</p>}
      {customer.kind === 'contact' && customer.contact.email && !isSealed(customer.contact.email) && <p className="truncate text-muted-foreground" title={customer.contact.email}>{customer.contact.email}</p>}
      {customer.kind === 'contact' && customer.contact.internalNote && (
        <p className="mt-1.5 flex gap-1.5 rounded-lg bg-warning/10 px-2 py-1.5 text-xs" title={t('internalNote')}>
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-label={t('internalNote')} />
          <ConfidentialText value={customer.contact.internalNote} className="whitespace-pre-line" />
        </p>
      )}
    </div>
  );
}
