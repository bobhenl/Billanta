'use client';

import { type FormEvent, useEffect, useRef, useState, useTransition } from 'react';
import { ChevronDown, Link2, Loader2, LockKeyhole, QrCode, ScanLine, Upload } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { REVERSE_CHARGE_CODE_VALUES, countryFeatures, homeCurrencyForCountry, isReverseChargeCode, isSealed, standardVatRate, supplierOrigin, vatRatesOn } from '@faktur/cz-compliance';
import { useRouter } from '@/i18n/navigation';
import { buttonClass, inputClass } from '@/components/modal';
import { toast } from '@/components/toaster';
import { Banner } from '@/components/banner';
import { DraftNotice } from '@/components/draft-notice';
import { useDashboardDraft } from '@/lib/use-persisted-draft';
import { MobileActionBar } from '@/components/mobile-action-bar';
import { InfoHint } from '@/components/info-hint';
import { formatMoney } from '@/lib/invoice-ui';
import { cn } from '@/lib/utils';
import { EXPENSE_CATEGORIES, isKnownCategory, vatOfGross, type Expense } from '@/lib/expense-ui';
import { QrCameraScanner } from '@/components/qr-camera-scanner';
import { scanInvoiceFile, type ScannedInvoice } from '@/lib/qr-scan';
import { useVault } from '@/components/vault/vault-provider';
import { encryptedUpload, encryptsFiles } from '@/lib/vault/files';
import { createExpense, updateExpense, type ExpenseInput } from './actions';
import { useOpenedContacts } from '@/components/vault/opened-contacts';

export interface SupplierOption {
  id: string;
  legalName: string;
  ico: string | null;
}

/** `POST /api/v1/ai/receipt` response (see `AiService.readReceipt`). */
interface ReceiptResult {
  suggestion: {
    supplier: { name: string | null; ico: string | null; dic: string | null };
    document_number: string | null;
    variable_symbol: string | null;
    issue_date: string | null;
    due_date: string | null;
    total_amount: number | null;
    vat_rate: number | null;
    currency: string;
    description: string | null;
    category: string | null;
    already_paid: boolean;
  };
  contact: SupplierOption | null;
}

const AI_ERRORS = ['ai_disabled', 'ai_key_missing', 'unsupported_file_type', 'ai_refused', 'ai_unparseable', 'ai_credits_exhausted'] as const;
const CURRENCY_OPTIONS = ['CZK', 'EUR', 'USD', 'GBP', 'PLN'];
const today = () => new Date().toISOString().slice(0, 10);
const day = (value: string | null | undefined) => (value ? value.slice(0, 10) : '');

/**
 * Create/edit form for an expense (received invoice, receipt). The top
 * drop zone first looks for a QR Faktura / QR Platba on the photo or PDF
 * (in the browser, no AI); only when the code doesn't carry the whole invoice
 * is the file sent to the AI reader. Either way it only pre-fills the fields –
 * nothing is saved until the user submits.
 */
export function ExpenseForm({
  autoScan = false,
  expense,
  initial,
  suppliers: storedSuppliers,
  country = 'CZ',
  home = homeCurrencyForCountry(country),
  identified = false
}: {
  /** Open the QR camera right away (dashboard "scan an invoice" tile). */
  autoScan?: boolean;
  /** Edit mode: the saved expense. */
  expense?: Expense;
  /** Create mode prefill (duplicate) – copied, never updated. */
  initial?: Expense;
  suppliers: SupplierOption[];
  /** The company's own currency, the default for a new expense. */
  home?: string;
  /** The company's tax country: its VAT rates, what counts as a domestic supplier, the CZ reverse-charge codes. */
  country?: string;
  /** VAT status "identified": it owes the tax on a foreign service, but files no kontrolní hlášení and deducts nothing. */
  identified?: boolean;
}) {
  const src = expense ?? initial;
  const t = useTranslations('expenses.form');
  const tLock = useTranslations('recordLock');
  const tCat = useTranslations('expenses.category');
  // Code names are shared with the invoice form.
  const tRc = useTranslations('invoiceForm.settings');
  const tDetail = useTranslations('expenses.detail');
  const locale = useLocale();
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [reading, setReading] = useState(false);
  const [aiFilled, setAiFilled] = useState(false);
  const [qrFilled, setQrFilled] = useState<ScannedInvoice['format'] | null>(null);
  const [cameraOpen, setCameraOpen] = useState(autoScan);
  // Důvěrný režim, "attachments": the receipt is stored encrypted after saving,
  // and the AI reads it only when the member ticks the one-time opt-in.
  const { vault, requestUnlock } = useVault();
  const encrypts = encryptsFiles(vault);
  const [aiOptIn, setAiOptIn] = useState(false);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);

  // Encrypted suppliers (contacts in Důvěrný režim) are opened here; their name never goes back as supplierNameRaw.
  const suppliers = useOpenedContacts(storedSuppliers);
  const sealedSupplier = (id: string | null) => Boolean(id && isSealed(storedSuppliers.find((s) => s.id === id)?.legalName));
  const plainName = (name: string | null | undefined) => (name && !isSealed(name) ? name : '');
  const [supplierContactId, setSupplierContactId] = useState(src?.supplierContactId ?? null);
  const [supplierName, setSupplierName] = useState(
    plainName(src?.supplierNameRaw ?? suppliers.find((s) => s.id === src?.supplierContactId)?.legalName)
  );
  // The name shows up once the browser has opened the linked supplier.
  useEffect(() => {
    if (supplierName || !supplierContactId) return;
    const name = plainName(suppliers.find((s) => s.id === supplierContactId)?.legalName);
    if (name) setSupplierName(name);
  }, [suppliers, supplierContactId, supplierName]);
  const [supplierIco, setSupplierIco] = useState(src?.supplierIco ?? '');
  const [supplierDic, setSupplierDic] = useState(src?.supplierDic ?? '');
  const [documentNumber, setDocumentNumber] = useState(src?.documentNumber ?? '');
  const [variableSymbol, setVariableSymbol] = useState(src?.variableSymbol ?? '');
  const [description, setDescription] = useState(src?.description ?? '');
  const [amount, setAmount] = useState(src?.amount ? String(Number(src.amount)) : '');
  const [vatRate, setVatRate] = useState(src ? String(Number(src.vatRate)) : String(standardVatRate(country, today()) ?? 0));
  const [currency, setCurrency] = useState(src?.currency ?? home);
  const [expenseDate, setExpenseDate] = useState(day(src?.expenseDate) || today());
  // The rates of the company's country on the expense day (CZ 21 / 12 %, SK 23 / 19 / 5 %, a pack its own).
  const vatRateOptions = vatRatesOn(country, /^\d{4}-\d{2}-\d{2}$/.test(expenseDate) ? expenseDate : today()).map(String);
  const currencyOptions = CURRENCY_OPTIONS.includes(home) ? CURRENCY_OPTIONS : [home, ...CURRENCY_OPTIONS];
  const [dueDate, setDueDate] = useState(day(src?.dueDate));
  const [category, setCategory] = useState(src?.category ?? '');
  const [paid, setPaid] = useState(Boolean(src?.paidAt));
  const [paidAt, setPaidAt] = useState(day(src?.paidAt) || today());
  const [receiptFileUrl, setReceiptFileUrl] = useState(src?.receiptFileUrl ?? '');
  const [note, setNote] = useState(src?.note ?? '');

  const [reverseCharge, setReverseCharge] = useState(src?.reverseCharge ?? false);
  const [reverseChargeCode, setReverseChargeCode] = useState(src?.reverseChargeCode ?? '');
  // Reverse charge needs a rate to self-assess; at 0 % there is nothing to report.
  const isReverseCharge = reverseCharge && Number(vatRate) > 0;
  // A service from abroad is not § 92a: the return files it by the DIČ prefix (ř. 5 EU, ř. 12 elsewhere).
  const rcOrigin = supplierOrigin({ supplierDic: supplierDic.trim() || null, supplierCountry: null }, country);
  // The § 92a codes belong to the Czech kontrolní hlášení only.
  const domesticCodes = countryFeatures(country).domesticReverseChargeCodes;
  // The KH / KV wording (§ 92a, sections B.1 / A.2) fits CZ and SK; a pack company gets the plain words.
  const legacy = country === 'CZ' || country === 'SK';
  // The supplier ID field takes an 8-digit IČO only (the API checks it), so a pack company
  // sees it only on an expense that already has one.
  const showIco = legacy || Boolean(src?.supplierIco);
  const rcLabel =
    rcOrigin === 'eu' ? tDetail('reverseChargeEu') : rcOrigin === 'third_country' ? tDetail('reverseChargeThird') : domesticCodes ? t('reverseChargeLabel') : t('reverseChargeLabelGeneric');
  const [moreOpen, setMoreOpen] = useState(
    Boolean(src?.supplierDic || src?.documentNumber || src?.variableSymbol || src?.note || src?.receiptFileUrl)
  );

  // A duplicate starts fresh; `?scan=1` keeps what is typed but opens the camera, not an old draft.
  // A picked receipt file cannot be kept, only its fields.
  const draft = useDashboardDraft('expense', expense?.id, {
    state: { supplierContactId, supplierName, supplierIco, supplierDic, documentNumber, variableSymbol, description, amount, vatRate, currency, expenseDate, dueDate, category, paid, paidAt, receiptFileUrl, note, reverseCharge, reverseChargeCode, moreOpen, aiFilled },
    enabled: !initial,
    restore: !autoScan,
    onRestore: (d) => {
      setSupplierContactId(d.supplierContactId && storedSuppliers.some((s) => s.id === d.supplierContactId) ? d.supplierContactId : null);
      setSupplierName(d.supplierName);
      setSupplierIco(d.supplierIco);
      setSupplierDic(d.supplierDic);
      setDocumentNumber(d.documentNumber);
      setVariableSymbol(d.variableSymbol);
      setDescription(d.description);
      setAmount(d.amount);
      setVatRate(d.vatRate);
      setCurrency(d.currency);
      setExpenseDate(d.expenseDate);
      setDueDate(d.dueDate);
      setCategory(d.category);
      setPaid(d.paid);
      setPaidAt(d.paidAt);
      setReceiptFileUrl(d.receiptFileUrl);
      setNote(d.note);
      setReverseCharge(d.reverseCharge);
      setReverseChargeCode(d.reverseChargeCode);
      setMoreOpen(d.moreOpen);
      setAiFilled(d.aiFilled);
    }
  });

  // Reverse charge: the amount is the net and the VAT comes on top (§ 92a ZDPH).
  const vatPart = isReverseCharge
    ? Math.round(Number(amount) * Number(vatRate)) / 100 || 0
    : vatOfGross(Number(amount) || 0, Number(vatRate) || 0);
  const basePart = isReverseCharge ? Number(amount) : Number(amount) - vatPart;

  function pickSupplier(name: string) {
    setSupplierName(name);
    const match = suppliers.find((s) => s.legalName.toLowerCase() === name.trim().toLowerCase());
    setSupplierContactId(match?.id ?? null);
    if (match?.ico) setSupplierIco(match.ico);
  }

  /** Exact values from the code win over anything the AI read. */
  function applyScan(scan: ScannedInvoice) {
    const ico = scan.supplierIco && /^\d{8}$/.test(scan.supplierIco) ? scan.supplierIco : null;
    const known = ico ? suppliers.find((s) => s.ico === ico) : undefined;
    if (known) {
      setSupplierContactId(known.id);
      setSupplierName(plainName(known.legalName));
    }
    if (ico) setSupplierIco(ico);
    if (scan.supplierDic) setSupplierDic(scan.supplierDic);
    if (scan.invoiceNumber) setDocumentNumber(scan.invoiceNumber);
    if (scan.variableSymbol) setVariableSymbol(scan.variableSymbol.replace(/\D/g, '').slice(0, 10));
    if (scan.amount != null) setAmount(String(scan.amount));
    if (scan.vatRate != null && vatRateOptions.includes(String(scan.vatRate))) setVatRate(String(scan.vatRate));
    else if (scan.taxDocument === false) setVatRate('0');
    if (scan.currency && currencyOptions.includes(scan.currency.toUpperCase())) setCurrency(scan.currency.toUpperCase());
    if (scan.issueDate) setExpenseDate(scan.issueDate);
    if (scan.dueDate) setDueDate(scan.dueDate);
    setDescription((d) => d || (scan.invoiceNumber ? t('qrDescription', { number: scan.invoiceNumber }) : scan.message ?? ''));
    setQrFilled(scan.format);
    // Show what the code filled in under "More details" so it gets checked.
    if (scan.supplierDic || scan.invoiceNumber || scan.variableSymbol) setMoreOpen(true);
  }

  async function readReceipt(file: File) {
    setReading(true);
    if (encrypts) setReceiptFile(file);
    const scan = await scanInvoiceFile(file);
    // QR Faktura carries the whole invoice: no need to bother the AI.
    if (scan && scan.format !== 'spayd') {
      applyScan(scan);
      setReading(false);
      if (fileRef.current) fileRef.current.value = '';
      toast({ text: t('qrFound'), tone: 'ok' });
      return;
    }
    // Encrypted receipts never reach the server readable unless the member said so for this one file.
    if (encrypts && !aiOptIn) {
      if (scan) applyScan(scan);
      setReading(false);
      if (fileRef.current) fileRef.current.value = '';
      toast({ text: t('receiptKeptLocal'), tone: 'ok' });
      return;
    }
    // The opt-in covers one receipt only.
    setAiOptIn(false);
    try {
      const body = new FormData();
      body.set('file', file);
      const res = await fetch('/api/ai/receipt', { method: 'POST', body });
      const data = (await res.json()) as ReceiptResult & { error?: string; message?: string };
      if (!res.ok) {
        const known = AI_ERRORS.includes(data.error as (typeof AI_ERRORS)[number]);
        throw new Error(known ? t(`aiErrors.${data.error as (typeof AI_ERRORS)[number]}`) : data.message ?? `HTTP ${res.status}`);
      }
      const s = data.suggestion;
      if (data.contact) {
        setSupplierContactId(data.contact.id);
        setSupplierName(plainName(suppliers.find((c) => c.id === data.contact!.id)?.legalName ?? data.contact.legalName));
        if (data.contact.ico && /^\d{8}$/.test(data.contact.ico)) setSupplierIco(data.contact.ico);
      } else if (s.supplier.name) {
        pickSupplier(s.supplier.name);
      }
      // The IČO field takes 8 digits only; a foreign company number (CRO,
      // HRB, EIN) has no field here, but its VAT ID does.
      if (s.supplier.ico && /^\d{8}$/.test(s.supplier.ico)) setSupplierIco(s.supplier.ico);
      const vatId = s.supplier.dic?.replace(/[\s.-]/g, '').toUpperCase();
      if (vatId && /^[A-Z]{2}[0-9A-Z]{2,12}$/.test(vatId)) setSupplierDic(vatId);
      if (s.document_number) setDocumentNumber(s.document_number);
      if (s.variable_symbol) setVariableSymbol(s.variable_symbol.replace(/\D/g, '').slice(0, 10));
      if (s.description) setDescription(s.description);
      if (s.total_amount !== null) setAmount(String(s.total_amount));
      if (s.vat_rate !== null) setVatRate(String(s.vat_rate));
      setCurrency(s.currency);
      if (s.issue_date) setExpenseDate(s.issue_date);
      if (s.due_date) setDueDate(s.due_date);
      if (s.category) setCategory(s.category);
      if (s.already_paid) {
        setPaid(true);
        setPaidAt(s.issue_date ?? today());
      }
      setAiFilled(true);
      if (s.document_number || s.variable_symbol) setMoreOpen(true);
      if (scan) applyScan(scan);
    } catch (error) {
      if (scan) applyScan(scan);
      else toast({ text: `${t('aiFailed')}: ${error instanceof Error ? error.message : String(error)}`, tone: 'err' });
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  /** Stores the read receipt with the saved expense, encrypted here first. */
  async function attachEncrypted(expenseId: string, file: File) {
    const key = await requestUnlock();
    if (!key) {
      toast({ text: t('receiptNotStored'), tone: 'err' });
      return;
    }
    try {
      const res = await fetch(`/api/expenses/${expenseId}/attachments`, { method: 'POST', body: await encryptedUpload(key, file, file.name) });
      if (!res.ok) throw new Error(String(res.status));
      setReceiptFile(null);
    } catch {
      toast({ text: t('receiptNotStored'), tone: 'err' });
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input: ExpenseInput = {
      supplierContactId,
      supplierNameRaw: sealedSupplier(supplierContactId) ? null : supplierName.trim() || null,
      // A pack contact's own ID (CRO number, KVK…) is not an IČO; the API takes only the 8 digits.
      supplierIco: /^\d{8}$/.test(supplierIco.trim()) ? supplierIco.trim() : null,
      supplierDic: supplierDic.trim() || null,
      documentNumber: documentNumber.trim() || null,
      variableSymbol: variableSymbol.trim() || null,
      description: description.trim(),
      amount: Number(amount),
      vatRate: Number(vatRate),
      reverseCharge: isReverseCharge,
      reverseChargeCode: isReverseCharge && rcOrigin === 'domestic' && domesticCodes && isReverseChargeCode(reverseChargeCode) ? reverseChargeCode : null,
      currency,
      expenseDate,
      dueDate: dueDate || null,
      paidAt: paid ? paidAt : null,
      category: category || null,
      receiptFileUrl: receiptFileUrl.trim() || null,
      note: note.trim() || null
    };
    startTransition(async () => {
      // Saving the form is the review a bank-rule draft waits for.
      const result = expense ? await updateExpense(expense.id, { ...input, needsReview: false }) : await createExpense(input);
      if (!result.ok) {
        const code = result.error;
        toast({ text: code === 'record_read_only' ? tLock('errors.record_read_only') : t.has(`errors.${code}`) ? t(`errors.${code}`) : t('saveFailed'), tone: 'err' });
        return;
      }
      draft.clear();
      toast({ text: t('saved'), tone: 'ok' });
      if (receiptFile && encrypts) await attachEncrypted(result.data.id, receiptFile);
      router.push(`/expenses/${result.data.id}`);
      router.refresh();
    });
  }

  const label = 'mb-1 flex min-h-5 items-center gap-2 text-xs font-semibold text-muted-foreground';
  const field = cn(inputClass, 'h-10');
  const actions = (
    <>
      <button type="submit" disabled={pending || reading} className={cn(buttonClass.primary, 'h-10')}>
        {pending && <Loader2 className="h-4 w-4 animate-spin" />}
        {expense ? t('saveChanges') : t('submit')}
      </button>
      <button
        type="button"
        onClick={() => router.push(expense ? `/expenses/${expense.id}` : '/expenses')}
        className={cn(buttonClass.secondary, 'h-10')}
      >
        {t('cancel')}
      </button>
    </>
  );

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-extrabold tracking-tight">{expense ? t('editTitle') : t('title')}</h1>
      <DraftNotice draft={draft} kind="expense" className="mt-4" />

      <button
        type="button"
        disabled={reading}
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const file = e.dataTransfer.files[0];
          if (file) void readReceipt(file);
        }}
        className="mt-5 flex w-full items-center gap-4 rounded-xl border-2 border-dashed border-primary/40 bg-primary/5 p-4 text-left transition-colors hover:border-primary hover:bg-primary/10 disabled:opacity-60"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
          {reading ? <Loader2 className="h-5 w-5 animate-spin" /> : <ScanLine className="h-5 w-5" />}
        </span>
        <span className="min-w-0">
          <span className="block font-bold">{reading ? t('aiReading') : t('aiTitle')}</span>
          <span className="block text-sm text-muted-foreground">{t('aiHint')}</span>
        </span>
        <Upload className="ml-auto hidden h-5 w-5 shrink-0 text-primary sm:block" />
      </button>
      {encrypts && (
        <div className="mt-2 space-y-1 rounded-lg border border-border p-3 text-sm">
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={aiOptIn} onChange={(e) => setAiOptIn(e.target.checked)} className="mt-0.5" />
            <span>
              <span className="font-semibold">{t('aiOptIn')}</span>
              <span className="block text-xs text-muted-foreground">{t('aiOptInHint')}</span>
            </span>
          </label>
          {receiptFile && (
            <p className="flex items-center gap-1 text-xs text-muted-foreground">
              <LockKeyhole className="h-3 w-3 shrink-0" aria-hidden="true" />
              {t('receiptWillEncrypt', { name: receiptFile.name })}
            </p>
          )}
        </div>
      )}
      <InfoHint hint={t('qrHint')} label={t('qrCamera')} className="mt-2" rowClassName="gap-2">
        <button type="button" className={buttonClass.secondary} onClick={() => setCameraOpen(true)} disabled={reading}>
          <QrCode className="h-4 w-4" />
          {t('qrCamera')}
        </button>
      </InfoHint>
      <QrCameraScanner
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onResult={(scan) => {
          setCameraOpen(false);
          applyScan(scan);
          toast({ text: t('qrFound'), tone: 'ok' });
        }}
      />
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void readReceipt(file);
        }}
      />
      {qrFilled && !aiFilled && (
        <Banner tone="info" className="mt-3">
          {qrFilled === 'spayd' ? t('qrCheckPayment') : t('qrCheck')}
        </Banner>
      )}
      {aiFilled && (
        <Banner tone="warn" className="mt-3">
          {t('aiCheck')}
        </Banner>
      )}

      <form
        className="mt-5 space-y-5"
        onSubmit={handleSubmit}
        // A required field inside the closed "More details" can't take focus; open it first.
        onInvalidCapture={(e) => (e.target as HTMLElement).closest('details')?.setAttribute('open', '')}
      >
        <section className="rounded-xl border border-border bg-card p-4">
          <h2 className="mb-3 text-sm font-bold">{t('supplierSection')}</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className={cn('block', showIco ? 'sm:col-span-2' : 'sm:col-span-3')}>
              <span className={label}>
                {t('supplierNameLabel')}
                {/* In the label row rather than under the input, so the row keeps the IČO field's height. */}
                {supplierContactId && (
                  <span className="ml-auto inline-flex min-w-0 items-center gap-1 font-normal text-success">
                    <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t('supplierLinked')}</span>
                  </span>
                )}
              </span>
              <input
                list="expense-suppliers"
                required
                className={field}
                placeholder={t('supplierNamePlaceholder')}
                value={supplierName}
                onChange={(e) => pickSupplier(e.target.value)}
              />
              <datalist id="expense-suppliers">
                {suppliers.filter((s) => !isSealed(s.legalName)).map((s) => (
                  <option key={s.id} value={s.legalName}>
                    {s.ico ?? ''}
                  </option>
                ))}
              </datalist>
            </label>
            {showIco && (
              <label className="block">
                <span className={label}>{t('icoLabel')}</span>
                <input
                  className={field}
                  inputMode="numeric"
                  pattern="\d{8}"
                  maxLength={8}
                  value={supplierIco}
                  onChange={(e) => setSupplierIco(e.target.value.replace(/\D/g, ''))}
                />
              </label>
            )}
          </div>
        </section>

        <section className="rounded-xl border border-border bg-card p-4">
          <h2 className="mb-3 text-sm font-bold">{t('amountSection')}</h2>
          {/* On phones the amount, rate and currency share one row: they belong together and are short. */}
          <div className="grid grid-cols-4 gap-3 sm:grid-cols-3">
            <label className="col-span-4 block sm:col-span-2">
              <span className={label}>{t('descriptionLabel')}</span>
              <input
                required
                className={field}
                placeholder={t('descriptionPlaceholder')}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <label className="col-span-4 block sm:col-span-1">
              <span className={label}>{t('categoryLabel')}</span>
              <select className={field} value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">{t('noCategory')}</option>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {tCat(c)}
                  </option>
                ))}
                {category && !isKnownCategory(category) && <option value={category}>{category}</option>}
              </select>
            </label>
            <label className="col-span-2 block sm:col-span-1">
              <span className={label}>{isReverseCharge ? t('amountLabelReverseCharge') : t('amountLabel')}</span>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                className={field}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
            <label className="block">
              <span className={label}>{t('vatRateLabel')}</span>
              <select className={field} value={vatRate} onChange={(e) => setVatRate(e.target.value)}>
                {[...new Set([...vatRateOptions, vatRate])].map((option) => (
                  <option key={option} value={option}>
                    {option} %
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className={label}>{t('currencyLabel')}</span>
              <select className={field} value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {[...new Set([...currencyOptions, currency])].map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {Number(amount) > 0 && Number(vatRate) > 0 && (
            <p className="mt-2 text-sm text-muted-foreground">
              <span className="amount">{t(isReverseCharge ? 'vatBreakdownReverseCharge' : 'vatBreakdown', {
                base: formatMoney(basePart, currency, locale),
                vat: formatMoney(vatPart, currency, locale)
              })}</span>
            </p>
          )}
          {Number(vatRate) > 0 && (
            <label className="mt-3 flex items-start gap-2.5 text-sm">
              <input
                type="checkbox"
                checked={reverseCharge}
                onChange={(e) => setReverseCharge(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
              />
              <InfoHint
                hint={
                  !legacy
                    ? t('reverseChargeHintGeneric')
                    : identified
                      ? t('reverseChargeHintIdentified', { rate: Number(vatRate) })
                      : rcOrigin === 'domestic'
                        ? t('reverseChargeHint')
                        : t('reverseChargeHintForeign')
                }
                label={rcLabel}
                className="min-w-0"
              >
                <span className="font-medium">{rcLabel}</span>
              </InfoHint>
            </label>
          )}
          {/* The codes are the domestic § 92a kinds; a service from abroad has none. */}
          {isReverseCharge && rcOrigin === 'domestic' && domesticCodes && (
            <label className="mt-3 block">
              <span className={label}>{tRc('reverseChargeCode')}</span>
              <select className={field} value={reverseChargeCode} onChange={(e) => setReverseChargeCode(e.target.value)}>
                <option value="">{tRc('reverseChargeCodeNone')}</option>
                {REVERSE_CHARGE_CODE_VALUES.map((code) => (
                  <option key={code} value={code}>
                    {code} – {tRc(`reverseChargeCodes.${code}`)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </section>

        <section className="rounded-xl border border-border bg-card p-4">
          <h2 className="mb-3 text-sm font-bold">{t('datesSection')}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <label className="block">
              <span className={label}>{t('expenseDateLabel')}</span>
              <input type="date" required className={field} value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} />
            </label>
            <label className="block">
              <span className={label}>{t('dueDateLabel')}</span>
              <input type="date" className={field} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </label>
            <div className="col-span-2 sm:col-span-1">
              <label className={cn(label, 'cursor-pointer text-foreground')}>
                <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} className="h-4 w-4 accent-primary" />
                {t('paidLabel')}
              </label>
              {paid && (
                <input type="date" aria-label={t('paidLabel')} className={field} value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
              )}
            </div>
          </div>
        </section>

        <details
          open={moreOpen || isReverseCharge}
          onToggle={(e) => setMoreOpen(e.currentTarget.open)}
          className="group rounded-xl border border-border bg-card p-4"
        >
          <summary className="flex cursor-pointer list-none items-center gap-1 text-sm font-bold [&::-webkit-details-marker]:hidden">
            {t('moreDetails')}
            <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
          </summary>
          {isReverseCharge && !identified && <p className="mt-2 text-xs text-muted-foreground">{t(legacy ? 'reverseChargeRequiredHint' : 'reverseChargeRequiredHintGeneric')}</p>}
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <label className="block">
              <span className={label}>{t(legacy ? 'dicLabel' : 'dicLabelGeneric')}</span>
              <input
                className={field}
                placeholder={legacy ? 'CZ12345678' : undefined}
                required={isReverseCharge}
                pattern="[A-Za-z]{2}[0-9A-Za-z]{2,12}"
                maxLength={14}
                value={supplierDic}
                onChange={(e) => setSupplierDic(e.target.value.replace(/\s/g, '').toUpperCase())}
              />
            </label>
            <label className="block">
              <span className={label}>{t('documentNumberLabel')}</span>
              <input className={field} maxLength={64} required={isReverseCharge && !identified} value={documentNumber} onChange={(e) => setDocumentNumber(e.target.value)} />
            </label>
            <label className="block">
              <span className={label}>{t('variableSymbolLabel')}</span>
              <input
                className={field}
                inputMode="numeric"
                maxLength={10}
                value={variableSymbol}
                onChange={(e) => setVariableSymbol(e.target.value.replace(/\D/g, ''))}
              />
            </label>
            <label className="block sm:col-span-3">
              <span className={label}>{t('noteLabel')}</span>
              <textarea rows={3} maxLength={2000} className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            <label className="block sm:col-span-3">
              <span className={label}>{t('receiptFileUrlLabel')}</span>
              <input
                className={field}
                placeholder={t('receiptFileUrlPlaceholder')}
                value={receiptFileUrl}
                onChange={(e) => setReceiptFileUrl(e.target.value)}
              />
            </label>
          </div>
        </details>

        {/* On phones the same two buttons sit in the bar pinned above the tab bar. */}
        <div className="hidden items-center gap-3 md:flex">{actions}</div>
        <MobileActionBar>{actions}</MobileActionBar>
      </form>
    </div>
  );
}
