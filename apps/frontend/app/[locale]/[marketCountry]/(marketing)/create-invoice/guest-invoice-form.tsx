'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { BIC_BY_BANK_CODE, splitAccount } from '@/lib/bank-account-input';
import {
  ChevronDown,
  Download,
  Globe2,
  Loader2,
  Mic,
  MicOff,
  Minus,
  Palette,
  Plus,
  Receipt,
  Save,
  Sparkles,
  Trash2,
  User,
  Wand2
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { InfoHint } from '@/components/info-hint';
import { CompanyLookup, fetchPublicCompanyHits } from '@/components/company-lookup';
import type { CompanyHit } from '@/lib/company-lookup';
import { forgetGuestInvoices, nextGuestNumber, readGuestInvoices, rememberGuestInvoice, type GuestInvoiceBody } from '@/lib/guest-invoices';
import { intlLocale } from '@/i18n/locales';
import { writePublicCountry } from '@/lib/public-country';
import { useMarketingCountry } from '@/components/marketing-country';
import { aiExampleFor } from '@/lib/ai-examples';
import { guestAiBody } from '@/lib/guest-ai';
import { professionPrefill } from '@/lib/profession-presets';
import { countryPack, defaultCountryFor, homeCurrencyForCountry, invoiceCurrencyOptions, isLegacyCountry, localized, sampleTaxId, standardVatRate, taxIdFields, vatRatesOn } from '@faktur/cz-compliance';
import { useOpenCountries } from '@/lib/use-open-countries';
import { DEFAULT_LOOK, guestStyleOf, lookFrom, type InvoiceLook } from '@/lib/invoice-look';
import { LookPicker } from '@/components/invoice-look/look-picker';
import { GuestPreviewPanel, useGuestPreview } from './guest-preview';

/**
 * "Make an invoice without an account" – everything stays in the browser
 * until the visitor clicks download; the backend renders the PDF and keeps
 * nothing. A short "what is it for" step tailors which fields show and
 * their defaults; the visitor can always switch to all fields. The supplier
 * block and the chosen profile are remembered in localStorage, and so is
 * each downloaded invoice (`lib/guest-invoices.ts`), so an account opened
 * later takes over the numbering and the customers.
 *
 * Next to the form (behind a "Náhled" button on phones) is the real PDF:
 * the backend words the model, the browser draws it (guest-preview.tsx), and
 * the download hands over that same file. The visitor picks the invoice
 * look (template, colour, font) the way a company does in its settings.
 *
 * Showcase extras: a company search by name or IČO over the public
 * registers (ARES, RPO, VIES) and an AI fill from free text or voice,
 * capped per visitor (and globally) by the backend.
 */
type Party = { name: string; street: string; city: string; postalCode: string; ico: string; dic: string };
/** `localAccount` and `taxIds` only for a pack country: its non-IBAN account and IDs beyond the two columns. */
type Supplier = Party & { email: string; phone: string; bankAccountNumber: string; bankCode: string; iban: string; swift: string; localAccount: string; taxIds: Record<string, string> };
type Item = { description: string; quantity: string; unit: string; unitPrice: string; vatRate: string };
/** `regular` replaces the two VAT cards where the country has no national VAT / GST (US sales tax, Hong Kong). */
type UseCase = 'freelancer' | 'vat' | 'regular' | 'foreign' | 'oneoff';
type Billing = 'hours' | 'goods' | 'project';
type Profile = { useCase: UseCase; billing: Billing };
type DocumentType = 'invoice' | 'proforma' | 'credit_note';
/** `?template=<slug>` from the public invoice templates (/invoice-templates/<slug>). */
type TemplateSlug = 'non-vat-payer' | 'vat-payer' | 'proforma-invoice' | 'credit-note' | 'reverse-charge' | 'identified-person';
type Draft = {
  savedAt: number;
  /** The visitor's local day the draft was saved; the dates come back only on that day. */
  day: string;
  profile: Profile | null;
  sellerCountry: string;
  currency: string;
  language: string;
  vatPayer: boolean;
  documentType: DocumentType;
  reverseCharge: boolean;
  relatedInvoiceNumber: string;
  paymentMethod: string;
  paymentLabel: string;
  paymentInstructions: string;
  supplier: Supplier;
  customer: Party;
  items: Item[];
  note: string;
  invoiceNumber: string;
  issueDate: string;
  taxableSupplyDate: string;
  dueDate: string;
  /** The invoice look; drafts from before it have none. */
  look?: InvoiceLook;
};
type AiQuota = { available: boolean; limit: number; remaining: number };
type AresPrefill = { ico: string; dic: string | null; legalName: string; addressStreet: string | null; addressCity: string | null; addressPostalCode: string | null };

const STORAGE_KEY = 'billanta.guestInvoice.supplier';
const PROFILE_KEY = 'billanta.guestInvoice.profile';
/**
 * The invoice being written, so a reload does not wipe it. iOS Safari reloads a
 * tab it dropped from memory, and visitors from a chat app reopen the link: a
 * Slovak visitor lost the customer and items eleven times in four minutes and
 * gave up. Kept for DRAFT_DAYS, removed once the PDF is downloaded.
 */
const DRAFT_KEY = 'billanta.guestInvoice.draft';
const DRAFT_DAYS = 3;
const emptyParty: Party = { name: '', street: '', city: '', postalCode: '', ico: '', dic: '' };
const emptySupplier: Supplier = { ...emptyParty, email: '', phone: '', bankAccountNumber: '', bankCode: '', iban: '', swift: '', localAccount: '', taxIds: {} };
/**
 * The backend knows five methods. PayPal, Revolut and a set-off go out as
 * "other" with their own name printed on the PDF, like a tenant's custom
 * method; the name follows the invoice's language, not the page's.
 */
const PAYMENT_METHODS = ['bank_transfer', 'cash', 'card', 'paypal', 'revolut', 'offset', 'cash_on_delivery', 'other'] as const;
const BASE_METHODS: readonly string[] = ['bank_transfer', 'cash', 'card', 'cash_on_delivery', 'other'];
const METHOD_LABELS: Record<string, Record<string, string>> = {
  paypal: { cs: 'PayPal', sk: 'PayPal', en: 'PayPal' },
  revolut: { cs: 'Revolut', sk: 'Revolut', en: 'Revolut' },
  offset: { cs: 'Zápočtem', sk: 'Zápočtom', en: 'Set-off' }
};
/** Methods where the customer needs to be told where to send the money. */
const METHODS_WITH_INSTRUCTIONS: readonly string[] = ['paypal', 'revolut', 'other'];
const UNIT_BY_BILLING: Record<Billing, string> = { hours: 'hod', goods: 'ks', project: '' };
const USE_CASES: { id: UseCase; icon: typeof User }[] = [
  { id: 'freelancer', icon: User },
  { id: 'vat', icon: Receipt },
  { id: 'foreign', icon: Globe2 },
  { id: 'oneoff', icon: Sparkles }
];
const NO_TAX_USE_CASES: { id: UseCase; icon: typeof User }[] = [
  { id: 'regular', icon: User },
  { id: 'foreign', icon: Globe2 },
  { id: 'oneoff', icon: Sparkles }
];
const BILLINGS: Billing[] = ['hours', 'goods', 'project'];
const DOCUMENT_TYPES: DocumentType[] = ['invoice', 'proforma', 'credit_note'];
const FILE_PREFIX: Record<DocumentType, string> = { invoice: 'faktura', proforma: 'zalohova-faktura', credit_note: 'dobropis' };
const TEMPLATE_PROFILE: Record<TemplateSlug, Profile> = {
  'non-vat-payer': { useCase: 'freelancer', billing: 'project' },
  'vat-payer': { useCase: 'vat', billing: 'project' },
  'proforma-invoice': { useCase: 'vat', billing: 'project' },
  'credit-note': { useCase: 'vat', billing: 'project' },
  'reverse-charge': { useCase: 'vat', billing: 'project' },
  'identified-person': { useCase: 'freelancer', billing: 'project' }
};
/** The four that change how people work; the rest live on the features page. */
const SHOWCASE = ['recurring', 'reminders', 'bank', 'ai'] as const;

const inputClass = 'w-full min-h-10 rounded-md border border-input bg-background px-3 py-2 text-sm max-sm:text-base outline-none ring-ring focus:ring-2';
const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const num = (v: string) => Number(v.replace(',', '.').replace(/\s/g, ''));

const addDays = (iso: string, days: number) => isoDate(new Date(new Date(`${iso}T12:00:00`).getTime() + days * 86_400_000));

/** Something the visitor typed for this invoice; an empty form is not worth keeping. */
function draftHasContent(d: Pick<Draft, 'customer' | 'items' | 'note' | 'supplier'>): boolean {
  return Boolean(d.customer.name.trim() || d.customer.ico.trim() || d.note.trim() || d.supplier.name.trim() || d.items.some((i) => i.description.trim() || i.unitPrice.trim()));
}

function readStorage<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function removeStorage(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Blocked storage: nothing was kept either.
  }
}
function writeStorage(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode / blocked storage: a convenience only.
  }
}

/**
 * `dictate`: the /dictate-invoice share page, where the voice fill is the whole point.
 * `openCountries`: the pack countries the server rendered with, so the country buttons do not grow after load.
 * `countryNames`: their names from the server's Intl. ICU versions disagree on some (Node's "Hongkong – ZAO
 * Číny" against a newer Chrome's "Hongkong"), and a name the browser builds itself then fails hydration.
 */
export function GuestInvoiceForm({
  dictate = false,
  openCountries,
  countryNames
}: {
  dictate?: boolean;
  openCountries?: string[];
  countryNames?: Record<string, string>;
}) {
  const t = useTranslations('guestInvoice');
  const tDemo = useTranslations('demo');
  const tHistory = useTranslations('guestHistory');
  const tLook = useTranslations('invoiceLook');
  const locale = useLocale();
  const regionNames = useMemo(() => new Intl.DisplayNames([intlLocale(locale)], { type: 'region' }), [locale]);
  const countryName = (code: string) => countryNames?.[code] ?? regionNames.of(code) ?? code;

  const [profile, setProfile] = useState<Profile | null>(null);
  const [draftUseCase, setDraftUseCase] = useState<UseCase | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [language, setLanguage] = useState(locale === 'sk' || locale === 'en' ? locale : 'cs');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [taxableSupplyDate, setTaxableSupplyDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  // The supplier's country picks the VAT rates, the home currency and the payment QR on the PDF.
  // CZ / SK, or a pack country this deployment opened (EXTRA_COUNTRIES, asked from the browser: the page is static).
  const [sellerCountry, setSellerCountry] = useState<string>(locale === 'sk' ? 'SK' : 'CZ');
  const countryTouched = useRef(false);
  const { open: packCountries, loaded: packsLoaded } = useOpenCountries(openCountries);
  // The site's country (the header pick, else the CDN country); applied once the open packs are known.
  const siteCountry = useMarketingCountry(locale === 'sk' ? 'SK' : 'CZ').chosen;
  // CZ and SK first, the rest by name in the page's language. The names come from the server, so the order hydrates too.
  const countryOptions = useMemo(() => {
    const collator = new Intl.Collator(intlLocale(locale));
    const name = (c: string) => countryNames?.[c] ?? regionNames.of(c) ?? c;
    return ['CZ', 'SK', ...[...packCountries].sort((a, b) => collator.compare(name(a), name(b)))];
  }, [packCountries, countryNames, regionNames, locale]);
  const [currency, setCurrency] = useState(locale === 'sk' ? 'EUR' : 'CZK');
  const [paymentMethod, setPaymentMethod] = useState('bank_transfer');
  const [paymentLabel, setPaymentLabel] = useState('');
  const [paymentInstructions, setPaymentInstructions] = useState('');
  const bankCodeRef = useRef<HTMLInputElement>(null);
  /** IBAN and SWIFT opened by hand where the profile hides them. */
  const [showIntl, setShowIntl] = useState(false);
  /** Phone width: the long lookup placeholder gets cut off there. */
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const phone = window.matchMedia('(max-width: 639px)');
    const apply = () => setNarrow(phone.matches);
    apply();
    phone.addEventListener('change', apply);
    return () => phone.removeEventListener('change', apply);
  }, []);
  /** Wide screen: the preview sits next to the form instead of behind a button. */
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const lg = window.matchMedia('(min-width: 1024px)');
    const apply = () => setWide(lg.matches);
    apply();
    lg.addEventListener('change', apply);
    return () => lg.removeEventListener('change', apply);
  }, []);
  const [look, setLook] = useState<InvoiceLook>(DEFAULT_LOOK);
  /** The preview could not be drawn in this browser; downloads go to the server as before. */
  const [previewOff, setPreviewOff] = useState(false);
  /** Document type, payment method and language, folded away until the visitor needs them. */
  const [moreDoc, setMoreDoc] = useState(false);
  const [moreNote, setMoreNote] = useState(false);
  const [vatPayer, setVatPayer] = useState(false);
  const [documentType, setDocumentType] = useState<DocumentType>('invoice');
  const [reverseCharge, setReverseCharge] = useState(false);
  const [relatedInvoiceNumber, setRelatedInvoiceNumber] = useState('');
  const [supplier, setSupplier] = useState<Supplier>(emptySupplier);
  const [customer, setCustomer] = useState<Party>(emptyParty);
  const standardRate = (country: string) => String(standardVatRate(country, isoDate(new Date())) ?? 0);
  const [items, setItems] = useState<Item[]>([{ description: '', quantity: '1', unit: '', unitPrice: '', vatRate: standardRate(locale === 'sk' ? 'SK' : 'CZ') }]);
  // The rates in force on the taxable supply date (Slovakia moved to 23/19/5 % in 2025).
  const vatRates = vatRatesOn(sellerCountry, (vatPayer && taxableSupplyDate) || issueDate || isoDate(new Date())).map(String);
  function changeCountry(next: string) {
    if (next === sellerCountry) return;
    const rates = vatRatesOn(next, isoDate(new Date())).map(String);
    setItems((list) => list.map((i) => (rates.includes(i.vatRate) ? i : { ...i, vatRate: standardRate(next) })));
    setCurrency((c) => (c === homeCurrencyForCountry(sellerCountry) ? homeCurrencyForCountry(next) : c));
    // A pack country's PDF is in English (the labels exist in cs / sk / en only, and Czech fits no pack country).
    if (!isLegacyCountry(next)) setLanguage('en');
    else if (!isLegacyCountry(sellerCountry)) setLanguage(locale === 'sk' || locale === 'en' ? locale : 'cs');
    setSellerCountry(next);
  }
  // The pack's rules for the supplier's country; null for CZ / SK, which keep the Czech form as it was.
  const pack = isLegacyCountry(sellerCountry) ? null : countryPack(sellerCountry);
  const packIds = pack ? taxIdFields(sellerCountry) : [];
  const packIdLabel = (column: 'ico' | 'dic') => {
    const f = packIds.find((x) => x.column === column);
    return f ? localized(f.label, language) : null;
  };
  // US sales tax and Hong Kong have no national rate: no VAT switch, prices go out without tax.
  const noTax = pack != null && (pack.indirectTax.kind === 'none' || standardVatRate(sellerCountry, isoDate(new Date())) == null);
  // Once the open countries are in, unless the visitor chose here: `?country=GB` (a country's sample
  // invoice, a template page's note) if open, else the site's country, else the language's own
  // (an English visitor gets the British form). Follows a later header pick too.
  useEffect(() => {
    if (!packsLoaded) return;
    const offered = ['CZ', 'SK', ...packCountries];
    // A draft's country this deployment has since closed falls back like a first visit.
    if (countryTouched.current && offered.includes(sellerCountry)) return;
    const asked = new URLSearchParams(window.location.search).get('country')?.toUpperCase();
    changeCountry(
      asked && offered.includes(asked) ? asked : siteCountry && offered.includes(siteCountry) ? siteCountry : defaultCountryFor(locale, offered)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packsLoaded, packCountries, siteCountry]);
  // The setup cards follow what the country has, not its code: without a national VAT / GST the VAT question goes.
  const useCases = noTax ? NO_TAX_USE_CASES : USE_CASES;
  const packTax = pack && !noTax ? localized(pack.indirectTax.name, locale === 'cs' || locale === 'sk' ? locale : 'en') : null;
  const packRates = vatRatesOn(sellerCountry, isoDate(new Date()))
    .filter((r) => r > 0)
    .map((r) => `${r} %`)
    .join(', ');
  const caseLabel = (id: UseCase, part: 'title' | 'text') =>
    packTax && (id === 'freelancer' || id === 'vat')
      ? t(`setup.packUseCases.${id}.${part}`, { tax: packTax, rates: packRates })
      : pack && id === 'foreign' && part === 'text'
        ? t('setup.packUseCases.foreign.text')
        : t(`setup.useCases.${id}.${part}`);
  useEffect(() => {
    if (noTax) setVatPayer(false);
    // A saved or chosen VAT answer has no meaning in a country without VAT, and "regular" none in one with it.
    setProfile((p) => (!p ? p : noTax && (p.useCase === 'freelancer' || p.useCase === 'vat') ? { ...p, useCase: 'regular' } : !noTax && p.useCase === 'regular' ? { ...p, useCase: 'freelancer' } : p));
    setDraftUseCase((d) => (noTax && (d === 'freelancer' || d === 'vat') ? 'regular' : !noTax && d === 'regular' ? 'freelancer' : d));
  }, [noTax]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  /** The form came back from a saved draft. */
  const [restored, setRestored] = useState(false);
  const draftReady = useRef(false);
  /** Invoices kept in this browser for an account opened later. */
  const [kept, setKept] = useState(0);

  // Defaults depend on the visitor's clock, so they're set after mount
  // (server and browser may be in different time zones).
  useEffect(() => {
    const today = isoDate(new Date());
    const history = readGuestInvoices();
    setKept(history.length);
    // Continue after the last downloaded number instead of starting the year again.
    const last = history.at(-1)?.invoiceNumber;
    setInvoiceNumber((last && nextGuestNumber(last)) || `${today.slice(0, 4)}0001`);
    setIssueDate(today);
    setTaxableSupplyDate(today);
    setDueDate(addDays(today, 14));
    const saved = readStorage<Partial<Supplier>>(STORAGE_KEY);
    if (saved) setSupplier({ ...emptySupplier, ...saved });
    const savedProfile = readStorage<Profile>(PROFILE_KEY);
    const template = new URLSearchParams(window.location.search).get('template');
    if (template && template in TEMPLATE_PROFILE) applyTemplate(template as TemplateSlug);
    else if (savedProfile?.useCase && savedProfile.billing) applyProfile(savedProfile, false);
    // The "what is it for" step would stand between the visitor and the microphone.
    else if (dictate) applyProfile({ useCase: 'freelancer', billing: 'project' }, false);
    // The profession guide's button: its typical items, the prices left to the visitor.
    const profession = professionPrefill(new URLSearchParams(window.location.search).get('profession'), language);
    if (profession) setItems(profession.map((i) => ({ ...i, unitPrice: '', vatRate: standardRate(sellerCountry) })));
    // A template or profession link starts a new invoice; anywhere else the unfinished one comes back.
    const previous = template || profession ? null : readStorage<Draft>(DRAFT_KEY);
    if (previous && Date.now() - previous.savedAt < DRAFT_DAYS * 86_400_000 && draftHasContent(previous)) {
      const draft = previous;
      if (draft.sellerCountry) {
        countryTouched.current = true;
        setSellerCountry(draft.sellerCountry);
      }
      setCurrency(draft.currency);
      setLanguage(draft.language);
      setVatPayer(draft.vatPayer);
      setDocumentType(draft.documentType);
      setReverseCharge(draft.reverseCharge);
      setRelatedInvoiceNumber(draft.relatedInvoiceNumber);
      setPaymentMethod(draft.paymentMethod);
      setPaymentLabel(draft.paymentLabel);
      setPaymentInstructions(draft.paymentInstructions);
      setSupplier({ ...emptySupplier, ...draft.supplier });
      setCustomer({ ...emptyParty, ...draft.customer });
      if (draft.items.length) setItems(draft.items);
      setNote(draft.note);
      setLook(lookFrom(draft.look));
      // Yesterday's dates would go out on today's invoice unnoticed.
      if (draft.day === today) {
        setInvoiceNumber(draft.invoiceNumber);
        setIssueDate(draft.issueDate);
        setTaxableSupplyDate(draft.taxableSupplyDate);
        setDueDate(draft.dueDate);
      }
      if (draft.profile) setProfile(draft.profile);
      setRestored(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const draftState: Omit<Draft, 'savedAt' | 'day'> = {
    profile,
    sellerCountry,
    currency,
    language,
    vatPayer,
    documentType,
    reverseCharge,
    relatedInvoiceNumber,
    paymentMethod,
    paymentLabel,
    paymentInstructions,
    supplier,
    customer,
    items,
    note,
    invoiceNumber,
    issueDate,
    taxableSupplyDate,
    dueDate,
    look
  };
  const draftJson = JSON.stringify(draftState);
  useEffect(() => {
    // The first run sees the empty form from before the restore above; it would delete the draft.
    if (!draftReady.current) {
      draftReady.current = true;
      return;
    }
    const parsed = JSON.parse(draftJson) as Omit<Draft, 'savedAt' | 'day'>;
    if (draftHasContent(parsed)) writeStorage(DRAFT_KEY, { ...parsed, savedAt: Date.now(), day: isoDate(new Date()) });
    else removeStorage(DRAFT_KEY);
  }, [draftJson]);

  function discardDraft() {
    removeStorage(DRAFT_KEY);
    window.location.reload();
  }

  function applyProfile(next: Profile, remember = true) {
    setProfile(next);
    if (remember) writeStorage(PROFILE_KEY, next);
    setVatPayer(next.useCase === 'vat');
    if (next.useCase === 'foreign') {
      setLanguage('en');
      // From CZ / SK a foreign customer usually pays in euros; a pack country keeps its own currency.
      if (isLegacyCountry(sellerCountry)) setCurrency('EUR');
    }
    const unit = UNIT_BY_BILLING[next.billing];
    setItems((list) => list.map((it) => (it.unit ? it : { ...it, unit })));
  }

  /** Presets the form for one public invoice template; the visitor's saved profile is left alone. */
  function applyTemplate(slug: TemplateSlug) {
    applyProfile(TEMPLATE_PROFILE[slug], false);
    if (slug === 'proforma-invoice') setDocumentType('proforma');
    if (slug === 'credit-note') {
      setDocumentType('credit_note');
      setShowAll(true);
    }
    if (slug === 'reverse-charge') setReverseCharge(true);
    if (slug === 'identified-person') {
      setShowAll(true);
      setNote(t('template.identifiedNote'));
    }
  }

  // Which optional parts are visible for the chosen profile ("all fields" shows everything).
  const visible = useMemo(() => {
    const u = profile?.useCase;
    return {
      dic: showAll || u === 'vat' || u === 'foreign',
      customerIds: showAll || u !== 'oneoff',
      contact: showAll || u === 'foreign' || u === 'vat',
      iban: showAll || u === 'foreign',
      duzp: vatPayer,
      language: showAll || u === 'foreign',
      unit: showAll || profile?.billing !== 'project',
      vatToggle: showAll || u === 'vat' || u === 'foreign'
    };
  }, [profile, showAll, vatPayer]);

  const total = useMemo(
    () =>
      items.reduce((sum, i) => {
        const base = (num(i.quantity) || 0) * (num(i.unitPrice) || 0);
        return sum + base * (1 + (vatPayer && !reverseCharge ? num(i.vatRate) || 0 : 0) / 100);
      }, 0),
    [items, vatPayer, reverseCharge]
  );

  const setItem = (index: number, patch: Partial<Item>) => setItems((list) => list.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  const newItem = (): Item => ({ description: '', quantity: '1', unit: profile ? UNIT_BY_BILLING[profile.billing] : '', unitPrice: '', vatRate: standardRate(sellerCountry) });

  function applySuggestion(result: AiResult) {
    const s = result.suggestion;
    if (s.items.length > 0) {
      setItems(
        s.items.slice(0, 50).map((i) => ({
          description: i.description,
          quantity: String(i.quantity),
          unit: profile ? UNIT_BY_BILLING[profile.billing] : '',
          unitPrice: String(i.unit_price),
          vatRate: String(i.vat_rate ?? standardRate(sellerCountry))
        }))
      );
    }
    setCurrency(s.currency);
    const issue = s.issue_date && /^\d{4}-\d{2}-\d{2}$/.test(s.issue_date) ? s.issue_date : issueDate;
    if (issue !== issueDate) {
      setIssueDate(issue);
      setTaxableSupplyDate(issue);
    }
    if (s.due_in_days != null && issue) setDueDate(addDays(issue, Math.max(0, Math.min(365, Math.round(s.due_in_days)))));
    if (result.ares) setCustomer(fromAres(result.ares));
    else if (s.customer.name || s.customer.ico) setCustomer((c) => ({ ...c, name: s.customer.name ?? c.name, ico: s.customer.ico ?? c.ico }));
  }

  function guestBody(): GuestInvoiceBody {
    return {
      country: sellerCountry,
      language,
      invoiceNumber: invoiceNumber.trim(),
      issueDate,
      taxableSupplyDate: vatPayer && taxableSupplyDate ? taxableSupplyDate : undefined,
      dueDate: dueDate || undefined,
      currency,
      paymentMethod: BASE_METHODS.includes(paymentMethod) ? paymentMethod : 'other',
      paymentMethodLabel: paymentMethod === 'other' ? paymentLabel.trim() || undefined : (METHOD_LABELS[paymentMethod]?.[language] ?? METHOD_LABELS[paymentMethod]?.cs),
      paymentInstructions: METHODS_WITH_INSTRUCTIONS.includes(paymentMethod) ? paymentInstructions.trim() || undefined : undefined,
      vatPayer,
      documentType,
      reverseCharge: vatPayer && reverseCharge,
      relatedInvoiceNumber: documentType === 'credit_note' ? relatedInvoiceNumber.trim() : undefined,
      supplier: pack
        ? {
            // A pack country has no Czech account / bank code; IBAN or the local account form instead.
            ...supplier,
            ico: packIdLabel('ico') ? supplier.ico : '',
            dic: packIdLabel('dic') ? supplier.dic : '',
            bankAccountNumber: '',
            bankCode: '',
            iban: paymentMethod === 'bank_transfer' && pack.payments.iban ? supplier.iban.replace(/\s/g, '') : '',
            swift: paymentMethod === 'bank_transfer' && pack.payments.iban ? supplier.swift.trim() : '',
            localAccount: paymentMethod === 'bank_transfer' && !pack.payments.iban ? supplier.localAccount.trim() : '',
            taxIds: Object.fromEntries(packIds.filter((f) => f.column === 'tax_ids').map((f) => [f.key, (supplier.taxIds?.[f.key] ?? '').trim()]))
          }
        : {
            ...supplier,
            localAccount: '',
            taxIds: undefined,
            iban: supplier.iban.replace(/\s/g, ''),
            // Printed only where the visitor sees the field, filled from the bank code if left empty.
            swift: paymentMethod === 'bank_transfer' && (visible.iban || showIntl) ? supplier.swift.trim() || BIC_BY_BANK_CODE[supplier.bankCode] || '' : ''
          },
      customer,
      note,
      items: items
        .filter((i) => i.description.trim())
        .map((i) => ({
          description: i.description.trim(),
          quantity: num(i.quantity),
          unit: i.unit,
          unitPrice: num(i.unitPrice),
          vatRate: vatPayer ? num(i.vatRate) || 0 : 0
        })),
      style: guestStyleOf(look)
    };
  }

  const body = guestBody();
  const bodyJson = JSON.stringify(body);
  // The preview starts once the PDF has what the backend requires; until then it explains what is missing.
  const previewReady = !!(body.supplier.name.trim() && body.customer.name.trim() && body.invoiceNumber && body.issueDate && (body.items as unknown[]).length);
  const preview = useGuestPreview(previewOff || !previewReady ? null : bodyJson);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    writeStorage(STORAGE_KEY, supplier);
    try {
      // The file the preview shows, when it was drawn from what the form says now; else the server draws it.
      const shown = preview.status === 'ready' && preview.json === bodyJson ? preview.pdf : null;
      const res = shown ? null : await fetch('/api/public/guest-invoice', { method: 'POST', headers: { 'content-type': 'application/json' }, body: bodyJson });
      if (res && !res.ok) {
        setError(res.status === 429 ? t('errors.rateLimited') : res.status === 503 ? t('errors.busy') : res.status === 400 ? t('errors.invalid') : t('errors.failed'));
        return;
      }
      const blob = shown ?? (await res!.blob());
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${FILE_PREFIX[documentType]}-${invoiceNumber.trim().replace(/[^\w.-]+/g, '_')}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      setKept(rememberGuestInvoice(body).length);
      removeStorage(DRAFT_KEY);
      setRestored(false);
      setDone(true);
    } catch {
      setError(t('errors.failed'));
    } finally {
      setBusy(false);
    }
  }

  if (!profile) {
    return (
      <section className="mt-8 rounded-xl border border-border bg-card p-4 sm:p-6" aria-labelledby="guest-setup">
        <h2 id="guest-setup" className="text-lg font-bold">
          {t('setup.title')}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('setup.lead')}</p>
        {/* First the country: it decides the currency, the tax question below, the ID labels and the payment details. */}
        {/* One select, not a button per country: with every pack open the buttons were a wall, worse on a phone. */}
        <label htmlFor="guest-setup-country" className="mt-5 block text-sm font-semibold">
          {t('setup.q0')}
        </label>
        <select
          id="guest-setup-country"
          className={`${inputClass} mt-2 sm:max-w-xs`}
          value={sellerCountry}
          onChange={(e) => {
            countryTouched.current = true;
            changeCountry(e.target.value);
            writePublicCountry(e.target.value);
          }}
        >
          {countryOptions.map((c) => (
            <option key={c} value={c}>
              {countryName(c)}
            </option>
          ))}
        </select>
        <p className="mt-5 text-sm font-semibold">{t('setup.q1')}</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {useCases.map(({ id, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setDraftUseCase(id)}
              aria-pressed={draftUseCase === id}
              className={`flex items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
                draftUseCase === id ? 'border-primary bg-accent/60' : 'border-border hover:bg-secondary'
              }`}
            >
              <Icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <span>
                <span className="block text-sm font-semibold">{caseLabel(id, 'title')}</span>
                <span className="block text-xs text-muted-foreground">{caseLabel(id, 'text')}</span>
              </span>
            </button>
          ))}
        </div>
        {draftUseCase && (
          <>
            <p className="mt-5 text-sm font-semibold">{t('setup.q2')}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {BILLINGS.map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => applyProfile({ useCase: draftUseCase, billing: b })}
                  className="rounded-full border border-border px-4 py-2 text-sm font-medium hover:border-primary hover:bg-accent/60"
                >
                  {t(`setup.billing.${b}`)}
                </button>
              ))}
            </div>
          </>
        )}
        <button
          type="button"
          onClick={() => {
            setShowAll(true);
            applyProfile({ useCase: noTax ? 'regular' : 'freelancer', billing: 'project' });
          }}
          className="mt-5 text-sm text-muted-foreground underline-offset-2 hover:underline"
        >
          {t('setup.skip')}
        </button>
      </section>
    );
  }

  // What the law asks for on this document: name, seat and IČO of the supplier on any business
  // document; a full tax document (VAT payer, not a proforma) also needs DUZP, the supplier's DIČ
  // and the customer's address. Marked with an asterisk and enforced by the browser.
  const taxDocument = vatPayer && documentType !== 'proforma';
  const docOpen = moreDoc || showAll || visible.language || documentType !== 'invoice' || paymentMethod !== 'bank_transfer';
  const partyFields = <P extends Party>(value: P, onChange: (v: P) => void, prefix: string, ids: boolean, req: { address: boolean; ico: boolean; dic: boolean }) => (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={t('fields.name')} hint={pack ? undefined : t('hints.lookup')} required className="sm:col-span-2">
        {/* The register search covers ARES, RPO and VIES; for a pack country it would only find Czech and Slovak firms. */}
        {pack ? (
          <input required className={inputClass} value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} autoComplete={`section-${prefix} organization`} />
        ) : (
        <CompanyLookup
          value={value.name}
          onChange={(name) => onChange({ ...value, name })}
          onPick={(hit) => onChange({ ...value, ...fromHit(hit) })}
          fetchHits={(q, part) => fetchPublicCompanyHits(q, null, part)}
          placeholder={t(narrow ? 'lookup.placeholderShort' : 'lookup.placeholder')}
          ariaLabel={t('fields.name')}
          inputClassName={inputClass}
          required
        />
        )}
      </Field>
      <Field label={t('fields.street')} required={req.address} className="sm:col-span-2">
        <input required={req.address} className={inputClass} value={value.street} onChange={(e) => onChange({ ...value, street: e.target.value })} autoComplete={`section-${prefix} street-address`} />
      </Field>
      <Field label={t('fields.city')} required={req.address}>
        <input required={req.address} className={inputClass} value={value.city} onChange={(e) => onChange({ ...value, city: e.target.value })} autoComplete={`section-${prefix} address-level2`} />
      </Field>
      <Field label={t('fields.postalCode')}>
        <input className={inputClass} value={value.postalCode} onChange={(e) => onChange({ ...value, postalCode: e.target.value })} autoComplete={`section-${prefix} postal-code`} />
      </Field>
      {ids && !pack && (
        <Field label={t('fields.ico')} required={req.ico}>
          <IcoInput value={value.ico} required={req.ico} onChange={(ico) => onChange({ ...value, ico })} onFound={(hit) => onChange({ ...value, ...fromHit(hit) })} />
        </Field>
      )}
      {ids && !pack && visible.dic && (
        <Field label={t('fields.dic')} required={req.dic}>
          <input required={req.dic} className={inputClass} value={value.dic} onChange={(e) => onChange({ ...value, dic: e.target.value })} />
        </Field>
      )}
      {/* A pack country names its own IDs (ABN, VAT registration number, USt-IdNr.); none is enforced here, the PDF prints what is filled in. */}
      {ids &&
        pack &&
        (['ico', 'dic'] as const).map((column) => {
          const label = packIdLabel(column);
          if (!label || (column === 'dic' && !visible.dic)) return null;
          // Not the pack's published example: that can be a real company's number.
          const spec = packIds.find((f) => f.column === column);
          const example = spec ? sampleTaxId(spec) : undefined;
          return (
            <Field key={column} label={label}>
              <input className={inputClass} maxLength={20} placeholder={example} value={value[column]} onChange={(e) => onChange({ ...value, [column]: e.target.value })} />
            </Field>
          );
        })}
    </div>
  );

  const downloadButton = (
    <button
      type="submit"
      form="guest-invoice-form"
      disabled={busy}
      className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-bold text-primary-foreground shadow-sm transition-opacity hover:opacity-90 disabled:opacity-60"
    >
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
      {t('download')}
    </button>
  );
  const actions = (
    <div className="flex flex-col items-start gap-3">
      {downloadButton}
      <p className="text-xs text-muted-foreground">{t('privacy')}</p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {done && (
        <div role="status" className="w-full rounded-xl border border-primary/30 bg-accent/50 p-4 text-sm">
          <p className="font-semibold">{t('doneTitle')}</p>
          <p className="mt-1 text-muted-foreground">{t('carryOver.title')}</p>
          {kept > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">
              {t('carryOver.where')}{' '}
              <button
                type="button"
                className="underline hover:text-foreground"
                onClick={() => {
                  forgetGuestInvoices();
                  setKept(0);
                }}
              >
                {t('carryOver.forget')}
              </button>
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/signup?from=guest" className="inline-flex rounded-full bg-primary px-5 py-2 text-sm font-bold text-primary-foreground hover:opacity-90">
              {t('carryOver.cta')}
            </Link>
            {kept > 0 && (
              <Link href="/create-invoice/my-invoices" className="inline-flex rounded-full border border-border px-5 py-2 text-sm font-semibold hover:bg-accent">
                {tHistory('link')}
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {restored && !done && (
        <div role="status" className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm">
          <p className="min-w-0 flex-1">{t('draft.restored')}</p>
          <button type="button" className="text-xs font-semibold text-muted-foreground hover:text-foreground hover:underline" onClick={discardDraft}>
            {t('draft.discard')}
          </button>
        </div>
      )}
      {kept > 0 && !done && (
        <div className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-primary/30 bg-accent/40 px-4 py-3 text-sm">
          <Save className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <p className="min-w-0 flex-1">
            <span className="font-semibold">{t('carryOver.title')}</span>{' '}
            <span className="text-muted-foreground">
              {t('carryOver.kept', { n: kept })} {t('carryOver.where')}
            </span>
          </p>
          <Link href="/signup?from=guest" className="font-semibold text-primary hover:underline">
            {t('carryOver.cta')}
          </Link>
          <Link href="/create-invoice/my-invoices" className="text-xs font-semibold text-muted-foreground hover:text-foreground hover:underline">
            {tHistory('link')}
          </Link>
          <button
            type="button"
            className="text-xs text-muted-foreground hover:text-foreground hover:underline"
            onClick={() => {
              forgetGuestInvoices();
              setKept(0);
            }}
          >
            {t('carryOver.forget')}
          </button>
        </div>
      )}
      <div className="mt-8 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-secondary/50 px-4 py-3 text-sm">
        <span className="text-muted-foreground">{t('setup.current')}</span>
        <span className="font-semibold">
          {countryName(sellerCountry)} · {caseLabel(profile.useCase, 'title')} · {t(`setup.billing.${profile.billing}`)}
        </span>
        <button
          type="button"
          onClick={() => {
            setDraftUseCase(profile.useCase);
            setProfile(null);
          }}
          className="text-primary hover:underline"
        >
          {t('setup.change')}
        </button>
        <label className="ml-auto flex items-center gap-2">
          <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
          {t('setup.showAll')}
        </label>
        <span className="w-full text-xs text-muted-foreground">{t('requiredLegend')}</span>
      </div>

      <AiFill vatPayer={vatPayer} country={sellerCountry} billing={profile.billing} onResult={applySuggestion} prominent={dictate} />

      {/* pb-16: room for the floating "Náhled" button below lg. */}
      <div className="mt-6 pb-16 lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start lg:gap-8 lg:pb-0">
        <form id="guest-invoice-form" onSubmit={submit} className="space-y-6">
          <section className="rounded-xl border border-border bg-card p-4 sm:p-6">
            <h2 className="text-base font-bold">{t('sections.document')}</h2>
            <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Field label={t('fields.number')} hint={t('hints.number')} required>
                <input required maxLength={40} className={inputClass} value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} />
              </Field>
              <Field label={t('fields.issueDate')} required>
                <input
                  required
                  type="date"
                  className={inputClass}
                  value={issueDate}
                  onChange={(e) => {
                    setIssueDate(e.target.value);
                    setTaxableSupplyDate(e.target.value);
                  }}
                />
              </Field>
              {visible.duzp && (
                <Field label={t('fields.taxableSupplyDate')} hint={t('hints.duzp')} required={taxDocument}>
                  <input type="date" required={taxDocument} className={inputClass} value={taxableSupplyDate} onChange={(e) => setTaxableSupplyDate(e.target.value)} />
                </Field>
              )}
              <Field
                label={t('fields.dueDate')}
                aside={
                  <span className="flex flex-wrap gap-x-3 gap-y-1">
                    {[7, 14, 30].map((d) => (
                      <button
                        key={d}
                        type="button"
                        disabled={!issueDate}
                        onClick={() => setDueDate(addDays(issueDate, d))}
                        className="text-xs text-primary hover:underline disabled:opacity-50"
                      >
                        {t('dueIn', { days: d })}
                      </button>
                    ))}
                  </span>
                }
              >
                <input type="date" className={inputClass} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </Field>
            </div>
            {docOpen ? (
              <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
                {/* A deposit invoice or credit note is an everyday need, so it stays one click away. */}
                <Field label={t('template.documentType')}>
                  <select className={inputClass} value={documentType} onChange={(e) => setDocumentType(e.target.value as DocumentType)}>
                    {DOCUMENT_TYPES.map((d) => (
                      <option key={d} value={d}>
                        {t(`template.documentTypes.${d}`)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t('fields.paymentMethod')}>
                  <select className={inputClass} value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {t(`methods.${m}`)}
                      </option>
                    ))}
                  </select>
                </Field>
                {visible.language && (
                  <Field label={t('fields.language')}>
                    <select className={inputClass} value={language} onChange={(e) => setLanguage(e.target.value)}>
                      <option value="cs">Čeština</option>
                      <option value="sk">Slovenčina</option>
                      <option value="en">English</option>
                    </select>
                  </Field>
                )}
                {documentType === 'credit_note' && (
                  <Field label={t('template.relatedInvoiceNumber')} required>
                    <input required maxLength={40} className={inputClass} value={relatedInvoiceNumber} onChange={(e) => setRelatedInvoiceNumber(e.target.value)} />
                  </Field>
                )}
                {paymentMethod === 'other' && (
                  <Field label={t('fields.paymentLabel')}>
                    <input maxLength={60} className={inputClass} placeholder={t('placeholders.paymentLabel')} value={paymentLabel} onChange={(e) => setPaymentLabel(e.target.value)} />
                  </Field>
                )}
                {METHODS_WITH_INSTRUCTIONS.includes(paymentMethod) && (
                  <Field label={t('fields.paymentInstructions')} hint={t('hints.paymentInstructions')} className="col-span-2">
                    <input
                      maxLength={300}
                      className={inputClass}
                      placeholder={t(`placeholders.instructions.${paymentMethod as 'paypal' | 'revolut' | 'other'}`)}
                      value={paymentInstructions}
                      onChange={(e) => setPaymentInstructions(e.target.value)}
                    />
                  </Field>
                )}
              </div>
            ) : (
              <button type="button" onClick={() => setMoreDoc(true)} className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
                <Plus className="h-4 w-4" />
                {t('moreDoc')}
              </button>
            )}
            {visible.vatToggle && !noTax && (
              <label className="mt-4 flex items-center gap-2 text-sm">
                <input type="checkbox" checked={vatPayer} onChange={(e) => setVatPayer(e.target.checked)} />
                <InfoHint label={t('fields.vatPayer')} hint={t('hints.vatPayer')}>
                  <span>{t('fields.vatPayer')}</span>
                </InfoHint>
              </label>
            )}
            {vatPayer && (showAll || reverseCharge) && (
              <label className="mt-3 flex items-center gap-2 text-sm">
                <input type="checkbox" checked={reverseCharge} onChange={(e) => setReverseCharge(e.target.checked)} />
                <InfoHint label={t('template.reverseCharge')} hint={t('template.hintReverseCharge')}>
                  <span>{t('template.reverseCharge')}</span>
                </InfoHint>
              </label>
            )}
            {documentType === 'credit_note' && <p className="mt-3 text-xs text-muted-foreground">{t('template.hintCreditNote')}</p>}
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-border bg-card p-4 sm:p-6">
              <h2 className="text-base font-bold">{t('sections.supplier')}</h2>
              <div className="mt-4 space-y-3">
                <Field label={t('fields.country')}>
                  <select
                    className={inputClass}
                    value={sellerCountry}
                    onChange={(e) => {
                      countryTouched.current = true;
                      changeCountry(e.target.value);
                      writePublicCountry(e.target.value);
                    }}
                  >
                    {countryOptions.map((c) => (
                      <option key={c} value={c}>
                        {countryName(c)}
                      </option>
                    ))}
                  </select>
                </Field>
                {pack && (
                  <p className="text-xs text-muted-foreground">
                    {t('pack.note', {
                      country: countryName(sellerCountry),
                      currency: pack.currency
                    })}
                  </p>
                )}
                {partyFields(supplier, setSupplier, 'supplier', true, { address: true, ico: profile.useCase !== 'oneoff', dic: taxDocument })}
                {pack && packIds.some((f) => f.column === 'tax_ids') && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {packIds
                      .filter((f) => f.column === 'tax_ids')
                      .map((f) => (
                        <Field key={f.key} label={localized(f.label, language)}>
                          <input
                            className={inputClass}
                            maxLength={40}
                            placeholder={sampleTaxId(f)}
                            value={supplier.taxIds?.[f.key] ?? ''}
                            onChange={(e) => setSupplier({ ...supplier, taxIds: { ...supplier.taxIds, [f.key]: e.target.value } })}
                          />
                        </Field>
                      ))}
                  </div>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  {visible.contact && (
                    <>
                      <Field label={t('fields.email')}>
                        <input type="email" className={inputClass} value={supplier.email} onChange={(e) => setSupplier({ ...supplier, email: e.target.value })} autoComplete="email" />
                      </Field>
                      <Field label={t('fields.phone')}>
                        <input type="tel" className={inputClass} value={supplier.phone} onChange={(e) => setSupplier({ ...supplier, phone: e.target.value })} autoComplete="tel" />
                      </Field>
                    </>
                  )}
                  {paymentMethod === 'bank_transfer' && pack && pack.payments.iban && (
                    <>
                      <Field label={t('fields.iban')}>
                        <input className={inputClass} placeholder={sellerCountry} value={supplier.iban} onChange={(e) => setSupplier({ ...supplier, iban: e.target.value })} />
                      </Field>
                      <Field label={t('fields.swift')}>
                        <input className={`${inputClass} uppercase`} maxLength={14} value={supplier.swift} onChange={(e) => setSupplier({ ...supplier, swift: e.target.value })} />
                      </Field>
                    </>
                  )}
                  {paymentMethod === 'bank_transfer' && pack && !pack.payments.iban && (
                    <Field label={t('pack.localAccount')} hint={t('pack.localAccountHint')} className="sm:col-span-2">
                      <input className={inputClass} maxLength={120} value={supplier.localAccount} onChange={(e) => setSupplier({ ...supplier, localAccount: e.target.value })} />
                    </Field>
                  )}
                  {paymentMethod === 'bank_transfer' && !pack && (
                    <>
                      <Field label={t('fields.accountWithCode')} hint={t('hints.account')} className="sm:col-span-2">
                        <span className="flex items-center gap-2">
                          <input
                            className={inputClass}
                            placeholder="19-123456789"
                            aria-label={t('fields.account')}
                            value={supplier.bankAccountNumber}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const split = splitAccount(raw);
                              if (split) {
                                setSupplier({ ...supplier, bankAccountNumber: split.number, bankCode: split.code, iban: split.iban ?? supplier.iban });
                              } else if (/^[\d-]+\/$/.test(raw.trim()) && !supplier.bankCode) {
                                // A typed slash means "the bank code comes next": jump there.
                                setSupplier({ ...supplier, bankAccountNumber: raw.trim().slice(0, -1) });
                                bankCodeRef.current?.focus();
                              } else {
                                setSupplier({ ...supplier, bankAccountNumber: raw });
                              }
                            }}
                          />
                          <span className="text-lg text-muted-foreground" aria-hidden="true">
                            /
                          </span>
                          <span className="w-24 shrink-0">
                            <input
                              ref={bankCodeRef}
                              className={inputClass}
                              placeholder="0100"
                              inputMode="numeric"
                              maxLength={4}
                              aria-label={t('fields.bankCode')}
                              value={supplier.bankCode}
                              onChange={(e) => setSupplier({ ...supplier, bankCode: e.target.value.replace(/\D/g, '') })}
                            />
                          </span>
                        </span>
                      </Field>
                      {visible.iban || showIntl ? (
                        <>
                          <Field label={t('fields.iban')} hint={t('hints.iban')}>
                            <input
                              className={inputClass}
                              placeholder={t('placeholders.iban')}
                              value={supplier.iban}
                              onChange={(e) => setSupplier({ ...supplier, iban: e.target.value })}
                            />
                          </Field>
                          <Field label={t('fields.swift')} hint={t('hints.swift')}>
                            <input
                              className={`${inputClass} uppercase`}
                              maxLength={14}
                              placeholder={BIC_BY_BANK_CODE[supplier.bankCode] ?? 'KOMBCZPP'}
                              value={supplier.swift}
                              onChange={(e) => setSupplier({ ...supplier, swift: e.target.value })}
                            />
                          </Field>
                        </>
                      ) : (
                        <button type="button" onClick={() => setShowIntl(true)} className="inline-flex items-center gap-1 justify-self-start text-sm font-medium text-primary hover:underline sm:col-span-2">
                          <Plus className="h-4 w-4" />
                          {t('addIbanSwift')}
                        </button>
                      )}
                    </>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">{t('hints.remembered')}</p>
              </div>
            </section>

            <section className="rounded-xl border border-border bg-card p-4 sm:p-6">
              <h2 className="text-base font-bold">{t('sections.customer')}</h2>
              <div className="mt-4">{partyFields(customer, setCustomer, 'customer', visible.customerIds, { address: taxDocument, ico: false, dic: false })}</div>
              {profile.useCase === 'foreign' && <p className="mt-3 text-xs text-muted-foreground">{t('hints.foreign')}</p>}
            </section>
          </div>

          <section className="rounded-xl border border-border bg-card p-4 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold">{t('sections.items')}</h2>
              <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                {t('fields.currency')}
                <select className={`${inputClass} w-auto py-1.5`} value={currency} onChange={(e) => setCurrency(e.target.value)}>
                  {invoiceCurrencyOptions(homeCurrencyForCountry(sellerCountry), locale, currency).map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
            </div>
            <ul className="mt-4 space-y-3">
              {items.map((item, index) => (
                <li key={index} className="grid grid-cols-6 gap-2 border-b border-border pb-3 last:border-0 sm:grid-cols-12">
                  <Field label={t('fields.description')} className={`col-span-6 ${DESCRIPTION_SPAN[`${visible.unit}-${vatPayer}`]}`}>
                    <input
                      required={index === 0}
                      maxLength={500}
                      className={inputClass}
                      placeholder={t(`placeholders.${profile.billing}`)}
                      value={item.description}
                      onChange={(e) => setItem(index, { description: e.target.value })}
                    />
                  </Field>
                  <Field label={t('fields.quantity')} className="col-span-3 sm:col-span-2">
                    <Stepper
                      value={item.quantity}
                      onChange={(quantity) => setItem(index, { quantity })}
                      decreaseLabel={t('quantityLess')}
                      increaseLabel={t('quantityMore')}
                    />
                  </Field>
                  {visible.unit && (
                    <Field label={t('fields.unit')} className="col-span-3 sm:col-span-1">
                      <input maxLength={20} className={inputClass} placeholder={t('fields.unitPlaceholder')} value={item.unit} onChange={(e) => setItem(index, { unit: e.target.value })} />
                    </Field>
                  )}
                  <Field label={t('fields.unitPrice')} className="col-span-3 sm:col-span-2">
                    <span className="relative block">
                      <input required inputMode="decimal" className={`${inputClass} pr-12`} value={item.unitPrice} onChange={(e) => setItem(index, { unitPrice: e.target.value })} />
                      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted-foreground">{currency}</span>
                    </span>
                  </Field>
                  {vatPayer && (
                    <Field label={t('fields.vatRate')} className="col-span-2 sm:col-span-2">
                      <select className={inputClass} value={item.vatRate} onChange={(e) => setItem(index, { vatRate: e.target.value })}>
                        {(vatRates.includes(item.vatRate) ? vatRates : [item.vatRate, ...vatRates]).map((r) => (
                          <option key={r} value={r}>
                            {r} %
                          </option>
                        ))}
                      </select>
                    </Field>
                  )}
                  <div className={`flex items-end justify-end ${vatPayer ? 'col-span-1' : 'col-span-3 sm:col-span-1'}`}>
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setItems((list) => list.filter((_, i) => i !== index))}
                        className="rounded-md p-2 text-muted-foreground hover:bg-secondary hover:text-destructive"
                        aria-label={t('removeItem')}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {/* Both links sit on one row; without the gap they ran into each other. */}
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
              {items.length < 50 && (
                <button type="button" onClick={() => setItems((list) => [...list, newItem()])} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
                  <Plus className="h-4 w-4" />
                  {t('addItem')}
                </button>
              )}
              {!(moreNote || note) && (
                <button type="button" onClick={() => setMoreNote(true)} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
                  <Plus className="h-4 w-4" />
                  {t('addNote')}
                </button>
              )}
            </div>
            {(moreNote || note) && (
              <Field label={t('fields.note')} className="mt-4">
                <textarea rows={2} maxLength={2000} className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
            )}
            <p className="mt-4 text-right text-lg font-bold">
              {t('total')}: {new Intl.NumberFormat(locale, { style: 'currency', currency }).format(total)}
            </p>
          </section>

          <details className="group rounded-xl border border-border bg-card p-4 sm:p-6">
            <summary className="flex cursor-pointer list-none items-center gap-2 text-base font-bold [&::-webkit-details-marker]:hidden">
              <Palette className="h-4 w-4 text-primary" aria-hidden="true" />
              <span className="flex-1">{tLook('title')}</span>
              <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <p className="mt-1 text-sm text-muted-foreground">{tLook('lead')}</p>
            <div className="mt-4">
              <LookPicker value={look} onChange={setLook} idPrefix="guest" />
            </div>
          </details>

          {!wide && actions}
        </form>
        <GuestPreviewPanel
          preview={previewOff ? { status: 'failed', reason: 'failed' } : preview}
          wide={wide}
          actions={actions}
          sheetAction={downloadButton}
          onDrawError={() => setPreviewOff(true)}
        />
      </div>

      <section className="mt-12" aria-labelledby="guest-features">
        <h2 id="guest-features" className="text-xl font-semibold tracking-tight">
          {t('showcase.title')}
        </h2>
        <dl className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {SHOWCASE.map((key) => (
            <div key={key}>
              <dt className="text-sm font-semibold">{t(`showcase.items.${key}.title`)}</dt>
              <dd className="mt-0.5 text-sm text-muted-foreground">{t(`showcase.items.${key}.text`)}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
          <Link href="/signup" className="inline-flex rounded-full bg-primary px-5 py-2 text-sm font-bold text-primary-foreground hover:opacity-90">
            {t('signup')}
          </Link>
          <Link href="/demo" className="text-sm font-medium text-primary hover:underline">
            {tDemo('cta')}
          </Link>
          <Link href="/features" className="text-sm font-medium text-primary hover:underline">
            {t('showcase.all')}
          </Link>
        </div>
      </section>
    </>
  );
}

function fromAres(p: AresPrefill): Party {
  return { name: p.legalName, ico: p.ico, dic: p.dic ?? '', street: p.addressStreet ?? '', city: p.addressCity ?? '', postalCode: p.addressPostalCode ?? '' };
}

function fromHit(hit: CompanyHit): Party {
  return { name: hit.name, ico: hit.ico ?? '', dic: hit.dic ?? '', street: hit.street ?? '', city: hit.city ?? '', postalCode: hit.postalCode ?? '' };
}

/**
 * "19-123456789/0100" (prefix optional, spaces around the slash fine) or a
 * Czech / Slovak IBAN, which carries the same three parts, split into the
 * account number and the bank code. Null for anything else, which is kept
 * as typed.
 */
/** IČO input that fills the rest from the registers once 8 digits are typed (Czech and Slovak IČO alike). */
function IcoInput({ value, required, onChange, onFound }: { value: string; required?: boolean; onChange: (v: string) => void; onFound: (hit: CompanyHit) => void }) {
  const t = useTranslations('guestInvoice');
  const [state, setState] = useState<'idle' | 'loading' | 'notFound' | 'found'>('idle');
  const lastLooked = useRef('');

  async function lookup(ico: string) {
    lastLooked.current = ico;
    setState('loading');
    const hit = (await fetchPublicCompanyHits(ico, null, 'fast')).find((h) => h.ico === ico);
    if (lastLooked.current !== ico) return;
    if (hit) onFound(hit);
    setState(hit ? 'found' : 'notFound');
  }

  return (
    <span className="flex flex-col gap-1">
      <span className="relative">
        <input
          className={inputClass}
          inputMode="numeric"
          required={required}
          value={value}
          placeholder="12345678"
          onChange={(e) => {
            onChange(e.target.value);
            setState('idle');
            const clean = e.target.value.replace(/\s/g, '');
            if (/^\d{8}$/.test(clean) && clean !== lastLooked.current) void lookup(clean);
          }}
        />
        {state === 'loading' && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
      </span>
      {state === 'found' && <span className="text-[11px] text-primary">{t('ares.found')}</span>}
      {state === 'notFound' && <span className="text-[11px] text-muted-foreground">{t('ares.notFound')}</span>}
    </span>
  );
}

type AiResult = {
  suggestion: {
    customer: { ico: string | null; name: string | null };
    items: { description: string; quantity: number; unit_price: number; vat_rate: number | null }[];
    currency: string;
    due_in_days: number | null;
    issue_date: string | null;
  };
  ares: AresPrefill | null;
  remaining: number;
};

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

/** Free text / dictation -> invoice fields, a few tries per visitor (backend-enforced). */
/** `prominent`: one big microphone, and the fill runs as soon as the visitor stops talking. */
function AiFill({
  vatPayer,
  country,
  billing,
  onResult,
  prominent = false
}: {
  vatPayer: boolean;
  /** The supplier's country (the visitor's pick, else the site's): the AI reads the text the way a company there would. */
  country: string;
  billing: Billing;
  onResult: (r: AiResult) => void;
  prominent?: boolean;
}) {
  const t = useTranslations('guestInvoice.ai');
  const locale = useLocale();
  const [quota, setQuota] = useState<AiQuota | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [listening, setListening] = useState(false);
  const recognition = useRef<SpeechRecognitionLike | null>(null);
  const [speechSupported, setSpeechSupported] = useState(false);

  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
    setSpeechSupported(Boolean(w.SpeechRecognition ?? w.webkitSpeechRecognition));
    fetch('/api/public/guest-invoice/ai')
      .then((r) => (r.ok ? (r.json() as Promise<AiQuota>) : null))
      .then((q) => q && setQuota(q))
      .catch(() => undefined);
  }, []);

  function toggleDictation() {
    if (listening) {
      recognition.current?.stop();
      return;
    }
    const w = window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = intlLocale(locale);
    rec.interimResults = false;
    const before = text;
    let combined = before;
    rec.onresult = (e) => {
      const said = Array.from(e.results)
        .map((r) => r[0]?.transcript ?? '')
        .join(' ');
      combined = `${before ? `${before} ` : ''}${said}`.slice(0, 1500);
      setText(combined);
    };
    rec.onend = () => {
      setListening(false);
      if (prominent && combined !== before && combined.trim().length >= 3) void run(combined);
    };
    recognition.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  }

  async function run(input = text) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch('/api/public/guest-invoice/ai', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: guestAiBody(input, vatPayer, country, locale)
      });
      const body = (await res.json().catch(() => ({}))) as Partial<AiResult> & { error?: string };
      if (!res.ok) {
        if (body.error === 'ai_guest_limit' || body.error === 'ai_global_limit') setQuota((q) => (q ? { ...q, remaining: 0 } : q));
        setMessage({ kind: 'error', text: t(`errors.${body.error === 'ai_guest_limit' || body.error === 'ai_global_limit' || body.error === 'ai_unavailable' ? body.error : 'failed'}`) });
        return;
      }
      onResult(body as AiResult);
      setQuota((q) => (q ? { ...q, remaining: body.remaining ?? q.remaining } : q));
      setMessage({ kind: 'ok', text: t('applied') });
    } catch {
      setMessage({ kind: 'error', text: t('errors.failed') });
    } finally {
      setBusy(false);
    }
  }

  if (quota && !quota.available) return null;
  const exhausted = quota?.remaining === 0;
  // Outside CZ / SK the example names a customer, ID and prices of the visitor's own country.
  const example = aiExampleFor(country, locale);

  return (
    <section className="mt-6 rounded-xl border border-primary/30 bg-accent/40 p-4 sm:p-6" aria-labelledby="guest-ai">
      <div className="flex flex-wrap items-center gap-2">
        <Wand2 className="h-5 w-5 text-primary" aria-hidden="true" />
        <h2 id="guest-ai" className="text-base font-bold">
          {t('title')}
        </h2>
        {quota && (
          <span className="ml-auto rounded-full bg-background px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
            {t('remaining', { remaining: quota.remaining, limit: quota.limit })}
          </span>
        )}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{t('lead')}</p>
      {prominent &&
        (speechSupported ? (
          <div className="mt-4 flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={toggleDictation}
              disabled={exhausted || busy}
              aria-pressed={listening}
              aria-label={listening ? t('stop') : t('tapToSpeak')}
              className={`flex h-20 w-20 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105 disabled:opacity-50 ${listening ? 'animate-pulse ring-8 ring-primary/25' : ''}`}
            >
              {busy ? <Loader2 className="h-8 w-8 animate-spin" /> : listening ? <MicOff className="h-8 w-8" /> : <Mic className="h-8 w-8" />}
            </button>
            <span className="text-sm font-semibold">{listening ? t('stop') : t('tapToSpeak')}</span>
          </div>
        ) : (
          <p className="mt-3 text-sm">{t('noSpeech')}</p>
        ))}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <textarea
          rows={2}
          maxLength={1500}
          className={`${inputClass} h-auto`}
          placeholder={example ? t(`placeholderGeneric.${billing}`, { ...example }) : t(`placeholder.${billing}`)}
          value={text}
          disabled={exhausted}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="flex gap-2 sm:flex-col">
          {speechSupported && !prominent && (
            <button
              type="button"
              onClick={toggleDictation}
              disabled={exhausted}
              aria-pressed={listening}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-border bg-background px-3 py-2 text-sm hover:bg-secondary disabled:opacity-50"
            >
              {listening ? <MicOff className="h-4 w-4 text-destructive" /> : <Mic className="h-4 w-4" />}
              {listening ? t('stop') : t('dictate')}
            </button>
          )}
          <button
            type="button"
            onClick={() => void run()}
            disabled={busy || exhausted || text.trim().length < 3}
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {t('run')}
          </button>
        </div>
      </div>
      {message && (
        <p role={message.kind === 'error' ? 'alert' : 'status'} className={`mt-2 text-sm ${message.kind === 'error' ? 'text-destructive' : 'text-primary'}`}>
          {message.text}
        </p>
      )}
      {exhausted && (
        <p className="mt-2 text-sm">
          {t('exhausted')}{' '}
          <Link href="/signup" className="font-semibold text-primary hover:underline">
            {t('signupCta')}
          </Link>
        </p>
      )}
    </section>
  );
}

/** Items row widths on the 12-column grid: the description takes what the other columns leave. */
const DESCRIPTION_SPAN: Record<string, string> = {
  'true-true': 'sm:col-span-4',
  'true-false': 'sm:col-span-6',
  'false-true': 'sm:col-span-5',
  'false-false': 'sm:col-span-7'
};

/** A number field with − and + on its sides; typing a decimal still works, the buttons step by one. */
function Stepper({ value, onChange, decreaseLabel, increaseLabel }: { value: string; onChange: (value: string) => void; decreaseLabel: string; increaseLabel: string }) {
  const step = (delta: number) => {
    const current = num(value) || 0;
    const next = Math.max(0, Math.round((current + delta) * 1000) / 1000);
    onChange(value.includes(',') ? String(next).replace('.', ',') : String(next));
  };
  const button = 'flex w-8 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-40';
  return (
    <span className="flex overflow-hidden rounded-lg border border-input bg-background transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
      <button type="button" className={`${button} border-r border-input`} onClick={() => step(-1)} disabled={(num(value) || 0) <= 0} aria-label={decreaseLabel}>
        <Minus className="h-3.5 w-3.5" />
      </button>
      <input required inputMode="decimal" className="w-full min-w-0 bg-transparent px-1 py-2 text-center text-sm outline-none" value={value} onChange={(e) => onChange(e.target.value)} />
      <button type="button" className={`${button} border-l border-input`} onClick={() => step(1)} aria-label={increaseLabel}>
        <Plus className="h-3.5 w-3.5" />
      </button>
    </span>
  );
}

function Field({ label, hint, required, className, aside, children }: { label: string; hint?: string; required?: boolean; className?: string; aside?: React.ReactNode; children: React.ReactNode }) {
  const text = (
    <span className="text-xs font-medium text-muted-foreground">
      {label}
      {required && (
        <span className="text-destructive" aria-hidden="true">
          {' *'}
        </span>
      )}
    </span>
  );
  const head = hint ? (
    <InfoHint label={label} hint={hint}>
      {text}
    </InfoHint>
  ) : (
    text
  );
  return (
    <label className={`flex min-w-0 flex-col gap-1 ${className ?? ''}`}>
      {aside ? (
        <span className="flex items-baseline justify-between gap-2">
          {head}
          <span className="hidden sm:contents">{aside}</span>
        </span>
      ) : (
        head
      )}
      {children}
      {/* A half column on a phone has no room beside the label, so the shortcuts go under the input. */}
      {aside && <span className="sm:hidden">{aside}</span>}
    </label>
  );
}
