'use client';

import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import { isLegacyCountry } from '@faktur/cz-compliance';
import { vaultCopyKey } from '@/lib/country-ui';
import {
  Ban,
  BellRing,
  BookmarkPlus,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  FileCode2,
  FilePlus2,
  Network,
  FileText,
  Pencil,
  Repeat,
  Repeat2,
  RotateCcw,
  Send,
  Stamp,
  Trash2,
  Undo2
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { buttonClass, inputClass, Modal } from '@/components/modal';
import { toast } from '@/components/toaster';
import { VAULT_EMAILS_CHANGED } from '@/components/vault/vault-email-outbox';
import { useCanDo, useCanWrite } from '@/components/access-provider';
import { fetchDecrypted } from '@/lib/vault/files';
import { ClientLinkNotice, useClientLinkKey } from '@/components/vault/client-link';
import { copyText } from '@/lib/clipboard';
import { useConvertDocument } from '@/components/vault/use-convert';
import { useVault } from '@/components/vault/vault-provider';
import { DocumentError, renderSealedIsdoc, renderSealedPdf, renderSealedUbl, saveDocument, sendWithSealedFiles } from '@/lib/vault/documents';
import { CONVERSIONS, type DocumentType, type InvoiceStatus } from '@/lib/invoice-ui';
import { cn } from '@/lib/utils';
import { NationalEInvoiceItems } from './national-einvoice-items';
import type { PeppolState } from './peppol-types';
import type { SealedDocument } from '@/lib/vault/content';
import {
  cancelInvoice,
  deleteInvoice,
  issueInvoice,
  markInvoicePaid,
  markInvoiceUnpaid,
  registerPeppol,
  rotateInvoiceLink,
  saveInvoiceAsTemplate,
  sendInvoice,
  sendReminder,
  sendViaPeppol,
  type ActionResult
} from '../actions';

type Dialog = null | 'issue' | 'paid' | 'cancel' | 'delete' | 'template' | 'send' | 'remind' | 'edit' | 'rotate' | 'ksef' | 'peppol';

/** TNumerKSeF of the FA(3) schema; the backend checks the same pattern. */
const KSEF_NUMBER =
  /^([1-9]((\d[1-9])|([1-9]\d))\d{7}|M\d{9}|[A-Z]{3}\d{7})-(20[2-9][0-9]|2[1-9][0-9]{2}|[3-9][0-9]{3})(0[1-9]|1[0-2])(0[1-9]|[1-2][0-9]|3[0-1])-([0-9A-F]{6})-?([0-9A-F]{6})-([0-9A-F]{2})$/;

/**
 * Everything one can do with a document, shown according to its state –
 * the toolbar of the invoice detail (after Fakturoid's/iDoklad's detail).
 * A read-only member keeps only what doesn't change the document: the files
 * and the customer's view.
 */
export function InvoiceActions({
  id,
  documentType,
  status,
  numbered,
  hasEmail,
  publicLink,
  defaultTemplateName,
  overdue = false,
  reminderCount = 0,
  total = 0,
  amountPaid = 0,
  currency = 'CZK',
  home = 'CZK',
  sentAt = null,
  editedAfterSend = false,
  hasCustomer = true,
  confidential = false,
  encryptedAttachments = [],
  sealedDoc = null,
  amountsSealed = false,
  isdoc: isdocOffered = true,
  ksef: ksefOffered = false,
  xrechnung = false,
  hybridPdf = null,
  taxCountry = null,
  peppol = null
}: {
  id: string;
  documentType: DocumentType;
  status: InvoiceStatus;
  numbered: boolean;
  hasEmail: boolean;
  /** The /i/ segment with its readable prefix (detail.links.public). */
  publicLink: string;
  defaultTemplateName: string;
  overdue?: boolean;
  reminderCount?: number;
  total?: number;
  amountPaid?: number;
  currency?: string;
  /** The company's own currency: CZK, or EUR for a Slovak one. */
  home?: string;
  sentAt?: string | null;
  /** Edited in place after the last send: the customer has an older copy. */
  editedAfterSend?: boolean;
  /** A draft's PDF preview needs a customer to print. */
  hasCustomer?: boolean;
  /** Printed texts are encrypted ("Důvěrný režim"): the browser makes the PDF, ISDOC and UBL. */
  confidential?: boolean;
  /** Encrypted attachments marked "send with email": the server can only attach them if the browser decrypts them for this one e-mail. */
  encryptedAttachments?: { id: string; encMeta: string }[];
  /** The printed texts when some are encrypted: the browser puts their key into the client link. */
  sealedDoc?: SealedDocument | null;
  /** Category "amounts": `total` is a placeholder; only a full payment without sums can be recorded. */
  amountsSealed?: boolean;
  /** ISDOC is a Czech format; a pack-country company gets UBL only. */
  isdoc?: boolean;
  /** A Polish company: the KSeF FA(3) file it uploads itself (Billanta does not send it). */
  ksef?: boolean;
  /** A company taxed in Germany also gets the XRechnung variant of the UBL. */
  xrechnung?: boolean;
  /** ZUGFeRD (DE) or Factur-X (FR): the PDF with the e-invoice XML inside, where the company's pack lists it. */
  hybridPdf?: 'zugferd' | 'facturx' | null;
  /** The company's tax country: IT and RO get their national e-invoice file too. */
  taxCountry?: string | null;
  /** Set when this deployment has a Peppol provider and the company's country can send. */
  peppol?: PeppolState | null;
}) {
  const t = useTranslations('doc');
  const tVault = useTranslations('vault.actions');
  const tVaultRoot = useTranslations('vault');
  const tLock = useTranslations('recordLock');
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [dialog, setDialog] = useState<Dialog>(null);
  // An encrypted document's PDF waits for a browser with the key (backend vault/vault-email.ts).
  const sentText = (data: unknown) => {
    const vaultEmail = (data as { vaultEmail?: 'waiting' | 'pdf_follows' } | null)?.vaultEmail;
    return vaultEmail === 'waiting' ? tVault('emailWaiting') : vaultEmail === 'pdf_follows' ? tVault('pdfFollows') : t('done.sent');
  };
  const afterSend = () => {
    window.dispatchEvent(new Event(VAULT_EMAILS_CHANGED));
    router.refresh();
  };
  // Off by default: passing the files through the server is the member's explicit choice for this e-mail.
  const [passFiles, setPassFiles] = useState(false);

  const convert = useConvertDocument();
  const clientKey = useClientLinkKey(id, sealedDoc);
  // Built here, never sent: the server-sent e-mail carries the same link without the #key.
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);
  const keyLink = clientKey.withKey(`${origin}/i/${publicLink}`);
  const copyKeyLink = async () => {
    try {
      await copyText(keyLink);
      toast({ text: tVault('linkCopied'), tone: 'ok' });
    } catch {
      toast({ text: t('actionFailed'), tone: 'err' });
    }
  };
  const [paidAt, setPaidAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [templateName, setTemplateName] = useState(defaultTemplateName);
  const [ksefNumber, setKsefNumber] = useState('');
  const ksefTyped = ksefNumber.trim().toUpperCase();
  const ksefInvalid = ksefTyped !== '' && !KSEF_NUMBER.test(ksefTyped);
  const locale = useLocale();
  const fmt = (n: number) => new Intl.NumberFormat(locale, { style: 'currency', currency }).format(n);
  const remaining = Math.max(0, Math.round((total - amountPaid) * 100) / 100);
  const [payMode, setPayMode] = useState<'full' | 'partial'>('full');
  const [payUnit, setPayUnit] = useState<'amount' | 'percent'>('amount');
  const [payValue, setPayValue] = useState('');
  const payNumber = Number(payValue.replace(',', '.')) || 0;
  const payAmount = payMode === 'full' || amountsSealed ? undefined : Math.round((payUnit === 'percent' ? (total * payNumber) / 100 : payNumber) * 100) / 100;
  const payInvalid = !amountsSealed && payMode === 'partial' && !(payAmount && payAmount > 0);
  // Provider fees (PayPal, Stripe, Wise…) and the home currency actually credited → net margin on the detail.
  const [feeValue, setFeeValue] = useState('');
  const [editReason, setEditReason] = useState('');
  const [receivedValue, setReceivedValue] = useState('');
  const num = (v: string) => Number(v.replace(/\s/g, '').replace(',', '.')) || undefined;
  // The server keeps no sums of a sealed document, fees and the credited amount included.
  const net = amountsSealed ? {} : { fee: num(feeValue), receivedCzk: currency === home ? undefined : num(receivedValue) };

  // The area level first, then the finer actions from Settings → Team (the backend checks the same).
  const canWriteArea = useCanWrite('invoices');
  const canCreate = useCanDo('invoices.create');
  const canRecurring = useCanWrite('recurring');
  const canIssue = useCanDo('invoices.issue') && canWriteArea;
  const canSend = useCanDo('invoices.send') && canWriteArea;
  const canCancel = useCanDo('invoices.cancel') && canWriteArea;
  const canRegisterPeppol = useCanDo('settings.integrations');
  // A live or delivered transmission is final; a rejected or failed one may be sent again.
  const peppolLive = !!peppol?.current && !['rejected', 'failed'].includes(peppol.current.status);
  const peppolStatusText = (status: string) => (t.has(`peppolSend.status.${status}`) ? t(`peppolSend.status.${status}`) : status);
  const peppolReasonText = (reason: string) => (t.has(`peppolSend.reason.${reason}`) ? t(`peppolSend.reason.${reason}`) : reason);
  const canEdit = canWriteArea && canCreate;
  const isDraft = status === 'draft' || status === 'pending_review';
  const menuItem = 'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold hover:bg-secondary disabled:opacity-60';
  const canPay = canEdit && status === 'issued' && documentType !== 'quote';
  // Issued but not sent yet: sending is the next step, so it takes the one primary slot.
  const sendFirst = canSend && numbered && status === 'issued' && !sentAt && hasEmail;
  const conversions = !canEdit || status === 'cancelled' || (!numbered && documentType !== 'quote') ? [] : CONVERSIONS[documentType];

  const { requestUnlock } = useVault();
  // Důvěrný režim: tick to attach the PDF/ISDOC drawn here; they pass through the server once.
  const [attachSealed, setAttachSealed] = useState(false);
  /** A backend code we have words for, or the generic line; raw codes and English server messages stay out of toasts. */
  const errorText = (code: string) => (t.has(`errors.${code}`) ? t(`errors.${code}`) : t('actionFailed'));
  const sealedError = (error: unknown) =>
    toast({
      text: error instanceof DocumentError && error.message === 'confidential_content' ? tVault('blocked') : errorText(error instanceof Error ? error.message : String(error)),
      tone: 'err'
    });

  /** The key stays in this tab: the server sends the encrypted texts, the browser opens and draws them. */
  const downloadSealed = (kind: 'pdf' | 'isdoc' | 'ubl') =>
    startTransition(async () => {
      const key = await requestUnlock();
      if (!key) return;
      try {
        const render = kind === 'pdf' ? renderSealedPdf : kind === 'isdoc' ? renderSealedIsdoc : renderSealedUbl;
        saveDocument(await render(key, id, { download: true }));
      } catch (error) {
        sealedError(error);
      }
    });

  /**
   * What the dialog's ticks allow, in one e-mail: the PDF/ISDOC drawn here and
   * the encrypted attachments decrypted here. Both pass through the server
   * once and are not stored.
   */
  const sendOnce = (withDocuments: boolean, withAttachments: boolean) =>
    startTransition(async () => {
      const key = await requestUnlock();
      if (!key) {
        if (withAttachments) toast({ text: tVault('unlockFirst'), tone: 'err' });
        return;
      }
      const attachments: File[] = [];
      try {
        for (const a of withAttachments ? encryptedAttachments : []) {
          attachments.push(await fetchDecrypted(`/api/files/invoices/${id}/attachments/${a.id}`, key, a.encMeta));
        }
      } catch {
        toast({ text: tVault('decryptFailed'), tone: 'err' });
        return;
      }
      try {
        const [pdf, isdoc] = withDocuments ? await Promise.all([renderSealedPdf(key, id), isdocOffered ? renderSealedIsdoc(key, id) : undefined]) : [];
        const data = await sendWithSealedFiles(id, { pdf, isdoc, attachments });
        setDialog(null);
        toast({ text: sentText(data), tone: 'ok' });
        afterSend();
      } catch (error) {
        if (error instanceof DocumentError && error.message === 'pass_files_waiting') toast({ text: tVault(vaultCopyKey('passFilesWaiting', taxCountry ?? 'CZ')), tone: 'err' });
        else sealedError(error);
      }
    });
  const withDocuments = !!confidential && attachSealed;
  const withAttachments = passFiles && encryptedAttachments.length > 0;

  const act = <T,>(fn: () => Promise<ActionResult<T>>, okText: string | ((data: T) => string), after?: (data: T) => void) =>
    startTransition(async () => {
      const result = await fn();
      setDialog(null);
      if (!result.ok) {
        const text =
          result.error === 'confidential_content'
            ? tVault('blocked')
            : result.error === 'contact_email_sealed'
              ? tVaultRoot('emailSealed')
              : result.error === 'record_read_only'
                ? tLock('errors.record_read_only')
                : errorText(result.error);
        toast({ text, tone: 'err' });
        return;
      }
      toast({ text: typeof okText === 'function' ? okText(result.data) : okText, tone: 'ok' });
      if (after) after(result.data);
      else router.refresh();
    });

  const sendButton = (
    <button
      type="button"
      className={sendFirst ? buttonClass.primary : buttonClass.secondary}
      disabled={pending || !hasEmail}
      title={hasEmail ? t('actions.send') : t('noEmail')}
      aria-label={t('actions.send')}
      onClick={() => setDialog('send')}
    >
      <Send className="h-4 w-4" />
      <span className={sendFirst ? undefined : 'hidden sm:inline'}>{t('actions.send')}</span>
    </button>
  );

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {sendFirst && sendButton}
        {isDraft && (
          <>
            {canIssue && (
              <button type="button" className={buttonClass.primary} disabled={pending} onClick={() => setDialog('issue')}>
                <Stamp className="h-4 w-4" />
                {documentType === 'quote' ? t('actions.issueQuote') : t('actions.issue')}
              </button>
            )}
            {canEdit && (
              <Link href={`/invoices/${id}/edit`} className={buttonClass.secondary} title={t('actions.edit')} aria-label={t('actions.edit')}>
                <Pencil className="h-4 w-4" />
                <span className="hidden sm:inline">{t('actions.edit')}</span>
              </Link>
            )}
          </>
        )}
        {/* An issued document is final by law, but people still look for
            "edit" on it: the button explains that and offers the right fix. */}
        {canEdit && !isDraft && numbered && status !== 'cancelled' && (
          <button type="button" className={buttonClass.secondary} title={t('actions.edit')} aria-label={t('actions.edit')} onClick={() => setDialog('edit')}>
            <Pencil className="h-4 w-4" />
            <span className="hidden sm:inline">{t('actions.edit')}</span>
          </button>
        )}
        {canPay && (
          <button type="button" className={sendFirst ? buttonClass.secondary : buttonClass.primary} disabled={pending} title={t('actions.markPaid')} onClick={() => setDialog('paid')}>
            <CheckCircle2 className="h-4 w-4" />
            <span className="sm:hidden">{t('actions.markPaidShort')}</span>
            <span className="hidden sm:inline">{t('actions.markPaid')}</span>
          </button>
        )}
        {/* A draft opens a stamped preview: no number, no payment QR yet. */}
        {confidential && (numbered || (isDraft && hasCustomer)) && (
          <button type="button" className={cn(buttonClass.secondary, 'px-3')} disabled={pending} title={tVault('pdfLocal')} onClick={() => downloadSealed('pdf')}>
            <FileText className="h-4 w-4" />
            PDF
          </button>
        )}
        {!confidential && (numbered || (isDraft && hasCustomer)) && (
          <a
            href={`/api/files/invoices/${id}/pdf`}
            target="_blank"
            rel="noreferrer"
            className={cn(buttonClass.secondary, 'px-3')}
            title={numbered ? t('actions.viewPdf') : t('actions.previewPdf')}
          >
            {/* Opens in a new tab, from where it can be printed or saved. */}
            <FileText className="h-4 w-4" />
            PDF
          </a>
        )}
        {canSend && numbered && status !== 'cancelled' && !sendFirst && sendButton}
        {/* The reminder email speaks of an overdue invoice, so it is offered only once the invoice is overdue,
            and never for a credit note, which pays money back. */}
        {canSend && status === 'issued' && overdue && (documentType === 'invoice' || documentType === 'proforma') && (
          <button
            type="button"
            className={buttonClass.secondary}
            disabled={pending || !hasEmail}
            title={hasEmail ? t('actions.remind') : t('noEmail')}
            aria-label={t('actions.remind')}
            onClick={() => setDialog('remind')}
          >
            <BellRing className="h-4 w-4" />
            <span className="hidden sm:inline">{t('actions.remind')}</span>
          </button>
        )}
        {(canEdit || canSend || canCancel || numbered) && (
          <MoreMenu label={t('actions.more')}>
            {canEdit && status === 'paid' && (
              <button
                type="button"
                className={menuItem}
                disabled={pending}
                onClick={() => act(() => markInvoiceUnpaid(id), t('done.unpaid'))}
              >
                <Undo2 className="h-4 w-4" />
                {t('actions.markUnpaid')}
              </button>
            )}
            {numbered && confidential && (
              <>
                {isdocOffered && (
                <button type="button" className={menuItem} disabled={pending} title={tVault('isdocLocal')} onClick={() => downloadSealed('isdoc')}>
                  <FileCode2 className="h-4 w-4" />
                  ISDOC
                </button>
                )}
                {(documentType === 'invoice' || documentType === 'credit_note') && (
                  <button type="button" className={menuItem} disabled={pending} title={tVault('ublLocal')} onClick={() => downloadSealed('ubl')}>
                    <FileCode2 className="h-4 w-4" />
                    UBL
                  </button>
                )}
              </>
            )}
            {numbered && !confidential && (
              <>
                {isdocOffered && (
                <a href={`/api/files/invoices/${id}/isdoc`} className={menuItem}>
                  <FileCode2 className="h-4 w-4" />
                  ISDOC
                </a>
                )}
                {(documentType === 'invoice' || documentType === 'credit_note') && (
                  <a href={`/api/files/invoices/${id}/ubl`} title={t(isLegacyCountry(taxCountry ?? 'CZ') ? 'actions.ublHint' : 'actions.ublHintGeneric')} className={menuItem}>
                    <FileCode2 className="h-4 w-4" />
                    UBL
                  </a>
                )}
                {ksefOffered && documentType === 'invoice' && (
                  <a href={`/api/files/invoices/${id}/ksef`} title={t('actions.ksefHint')} className={menuItem}>
                    <FileCode2 className="h-4 w-4" />
                    KSeF FA(3)
                  </a>
                )}
                {/* A correction names the corrected invoice's KSeF number, which only the company knows. */}
                {ksefOffered && documentType === 'credit_note' && (
                  <button type="button" className={menuItem} title={t('actions.ksefHint')} onClick={() => setDialog('ksef')}>
                    <FileCode2 className="h-4 w-4" />
                    KSeF FA(3)
                  </button>
                )}
                {xrechnung && (documentType === 'invoice' || documentType === 'credit_note') && (
                  <a href={`/api/files/invoices/${id}/xrechnung`} title={t('actions.xrechnungHint')} className={menuItem}>
                    <FileCode2 className="h-4 w-4" />
                    XRechnung
                  </a>
                )}
                {hybridPdf && (documentType === 'invoice' || documentType === 'credit_note') && (
                  <a href={`/api/files/invoices/${id}/zugferd`} title={t('actions.hybridPdfHint')} className={menuItem}>
                    <FileCode2 className="h-4 w-4" />
                    {hybridPdf === 'zugferd' ? 'ZUGFeRD PDF' : 'Factur-X PDF'}
                  </a>
                )}
                {(documentType === 'invoice' || documentType === 'credit_note') && (
                  <NationalEInvoiceItems id={id} taxCountry={taxCountry} className={menuItem} />
                )}
                {peppol && canSend && status !== 'cancelled' && (
                  <button type="button" className={menuItem} disabled={pending} onClick={() => setDialog('peppol')}>
                    <Network className="h-4 w-4" />
                    {peppol.current ? `${t('peppolSend.action')} · ${peppolStatusText(peppol.current.status)}` : t('peppolSend.action')}
                  </button>
                )}
              </>
            )}
            {conversions.map((to) => (
              <button
                key={to}
                type="button"
                className={menuItem}
                disabled={pending}
                onClick={() => act(() => convert(id, to), t('done.converted'), (doc) => router.push(`/invoices/${doc.id}`))}
              >
                <Repeat2 className="h-4 w-4" />
                {t(`actions.convertTo.${to}`)}
              </button>
            ))}
            {canEdit && (
              <Link href={`/invoices/new?from=${id}`} className={menuItem}>
                <Copy className="h-4 w-4" />
                {t('actions.duplicate')}
              </Link>
            )}
            {canRecurring && documentType === 'invoice' && (
              <Link href={`/invoices/recurring/new?from=${id}`} className={menuItem}>
                <Repeat className="h-4 w-4" />
                {t('actions.makeRecurring')}
              </Link>
            )}
            {/* Same copy, but the due date follows the default term ("Podle faktury" in the new-invoice form). */}
            {canEdit && documentType !== 'credit_note' && (
              <Link href={`/invoices/new?from=${id}&similar=1`} className={menuItem}>
                <FilePlus2 className="h-4 w-4" />
                {t('actions.issueSimilar')}
              </Link>
            )}
            {canEdit && (
              <button type="button" className={menuItem} onClick={() => setDialog('template')}>
                <BookmarkPlus className="h-4 w-4" />
                {t('actions.saveTemplate')}
              </button>
            )}
            {numbered && (
              <a href={clientKey.withKey(`/i/${publicLink}?preview=1`)} target="_blank" rel="noreferrer" className={menuItem}>
                <ExternalLink className="h-4 w-4" />
                {t('actions.publicLink')}
              </a>
            )}
            {/* Actions that break or throw something away sit apart from the everyday ones. */}
            {((canSend && numbered) || (canCancel && (status === 'issued' || isDraft))) && <div role="separator" className="my-1 border-t border-border" />}
            {canSend && numbered && (
              <button type="button" className={menuItem} onClick={() => setDialog('rotate')}>
                <RotateCcw className="h-4 w-4" />
                {t('actions.rotateLink')}
              </button>
            )}
            {canCancel && status === 'issued' && (
              <button type="button" className={`${menuItem} hover:text-destructive`} onClick={() => setDialog('cancel')}>
                <Ban className="h-4 w-4" />
                {t('actions.cancel')}
              </button>
            )}
            {canCancel && isDraft && (
              <button type="button" className={`${menuItem} hover:text-destructive`} onClick={() => setDialog('delete')}>
                <Trash2 className="h-4 w-4" />
                {t('actions.delete')}
              </button>
            )}
          </MoreMenu>
        )}
      </div>

      {canSend && editedAfterSend && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          <div className="min-w-0">
            <p className="font-semibold">{t('correction.title')}</p>
            <p className="text-muted-foreground">{t('correction.body', { date: sentAt ? new Date(sentAt).toLocaleDateString(locale) : '' })}</p>
          </div>
          <button type="button" className={buttonClass.primary} disabled={pending || !hasEmail} title={hasEmail ? undefined : t('noEmail')} onClick={() => setDialog('send')}>
            <Send className="h-4 w-4" />
            {t('correction.send')}
          </button>
        </div>
      )}

      <Modal
        open={dialog === 'issue'}
        onClose={() => setDialog(null)}
        title={t('confirm.issueTitle')}
        footer={
          <>
            <button type="button" className={buttonClass.secondary} onClick={() => setDialog(null)}>
              {t('confirm.back')}
            </button>
            <button type="button" className={buttonClass.primary} disabled={pending} onClick={() => act(() => issueInvoice(id), t('done.issued'))}>
              {t('actions.issue')}
            </button>
          </>
        }
      >
        <p className="text-muted-foreground">{t('confirm.issueBody')}</p>
      </Modal>

      <Modal
        open={dialog === 'paid'}
        onClose={() => setDialog(null)}
        title={payMode === 'partial' && !amountsSealed ? t('partial.record') : t('confirm.paidTitle')}
        footer={
          <>
            <button type="button" className={buttonClass.secondary} onClick={() => setDialog(null)}>
              {t('confirm.back')}
            </button>
            <button
              type="button"
              className={buttonClass.primary}
              disabled={pending || payInvalid}
              onClick={() => act(() => markInvoicePaid(id, paidAt, payAmount, net), payAmount && payAmount < remaining ? t('done.partial') : t('done.paid'))}
            >
              {payMode === 'full' || amountsSealed ? t('actions.markPaid') : t('partial.record')}
            </button>
          </>
        }
      >
        {amountsSealed && <p className="mb-3 text-sm text-muted-foreground">{tVaultRoot('amounts.paidSealed')}</p>}
        <div className={`mb-3 grid grid-cols-2 gap-2 text-sm ${amountsSealed ? 'hidden' : ''}`}>
          {(['full', 'partial'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setPayMode(m)}
              className={`rounded-lg border px-3 py-2 font-semibold ${payMode === m ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'}`}
            >
              <span className="amount">{m === 'full' ? t('partial.full', { amount: fmt(remaining) }) : t('partial.partial')}</span>
            </button>
          ))}
        </div>
        {payMode === 'partial' && !amountsSealed && (
          <div className="mb-3">
            <span className="mb-1 block text-xs font-semibold text-muted-foreground">{t('partial.amountLabel')}</span>
            <div className="flex gap-2">
              <input className={inputClass} inputMode="decimal" autoFocus value={payValue} onChange={(e) => setPayValue(e.target.value.replace(/[^\d.,]/g, ''))} placeholder={payUnit === 'percent' ? '50' : String(remaining)} />
              <select className={`${inputClass} w-24`} value={payUnit} onChange={(e) => setPayUnit(e.target.value as 'amount' | 'percent')}>
                <option value="amount">{currency}</option>
                <option value="percent">%</option>
              </select>
            </div>
            {payUnit === 'percent' && payAmount ? <p className="mt-1 text-xs text-muted-foreground">= {fmt(payAmount)}</p> : null}
            {amountPaid > 0 && <p className="mt-1 text-xs text-muted-foreground"><span className="amount">{t('partial.alreadyPaid', { amount: fmt(amountPaid) })}</span></p>}
          </div>
        )}
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-muted-foreground">{t('fields.paidAt')}</span>
          <input type="date" className={inputClass} value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
        </label>
        <details className={`mt-3 rounded-lg border border-border px-3 py-2 text-sm ${amountsSealed ? 'hidden' : ''}`}>
          <summary className="cursor-pointer font-semibold text-muted-foreground">{t('net.toggle')}</summary>
          <p className="mt-1 text-xs text-muted-foreground">{t('net.hint')}</p>
          <div className={`mt-2 grid gap-2 ${currency === home ? '' : 'sm:grid-cols-2'}`}>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-muted-foreground">{t('net.fee', { currency })}</span>
              <input className={inputClass} inputMode="decimal" value={feeValue} onChange={(e) => setFeeValue(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="0" />
            </label>
            {currency !== home && (
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-muted-foreground">{t('net.received', { home })}</span>
                <input className={inputClass} inputMode="decimal" value={receivedValue} onChange={(e) => setReceivedValue(e.target.value.replace(/[^\d.,]/g, ''))} placeholder={home} />
              </label>
            )}
          </div>
        </details>
      </Modal>

      <Modal
        open={dialog === 'send'}
        onClose={() => setDialog(null)}
        title={editedAfterSend ? t('correction.title') : t('confirm.sendTitle')}
        footer={
          <>
            <button type="button" className={buttonClass.secondary} onClick={() => setDialog(null)}>
              {t('confirm.back')}
            </button>
            <button
              type="button"
              className={buttonClass.primary}
              disabled={pending}
              onClick={() => (withDocuments || withAttachments ? sendOnce(withDocuments, withAttachments) : act(() => sendInvoice(id), sentText, afterSend))}>
              <Send className="h-4 w-4" />
              {editedAfterSend ? t('correction.send') : t('actions.send')}
            </button>
          </>
        }
      >
        <p className="text-muted-foreground">{editedAfterSend ? t('correction.sendBody') : t('confirm.sendBody')}</p>
        {confidential && (
          <>
            <label className="mt-3 flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-primary" checked={attachSealed} onChange={(e) => setAttachSealed(e.target.checked)} />
              <span>{tVault(vaultCopyKey('attachOnce', taxCountry ?? 'CZ'))}</span>
            </label>
            <p className="mt-2 text-xs text-muted-foreground">{tVault(vaultCopyKey(attachSealed ? 'attachOnceHint' : 'sendHint', taxCountry ?? 'CZ'))}</p>
          </>
        )}
        {encryptedAttachments.length > 0 && (
          <label className="mt-3 flex items-start gap-2 rounded-lg border border-border p-3 text-sm">
            <input type="checkbox" checked={passFiles} onChange={(e) => setPassFiles(e.target.checked)} className="mt-0.5" />
            <span>
              <span className="font-semibold">{tVault('passFiles', { n: encryptedAttachments.length })}</span>
              <span className="block text-xs text-muted-foreground">{tVault('passFilesHint')}</span>
            </span>
          </label>
        )}
        {sealedDoc && (
          <>
            {clientKey.state === 'ready' && (
              <div className="mt-3 flex gap-2">
                <input
                  readOnly
                  value={keyLink}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label={tVault('keyLink')}
                  className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 font-mono text-xs"
                />
                <button type="button" onClick={copyKeyLink} className={buttonClass.secondary}>
                  <Copy className="h-4 w-4" />
                  {tVault('copyLink')}
                </button>
              </div>
            )}
            <ClientLinkNotice link={clientKey} serverEmail className="mt-3" />
          </>
        )}
      </Modal>

      <Modal
        open={dialog === 'remind'}
        onClose={() => setDialog(null)}
        title={t('confirm.remindTitle')}
        footer={
          <>
            <button type="button" className={buttonClass.secondary} onClick={() => setDialog(null)}>
              {t('confirm.back')}
            </button>
            <button type="button" className={buttonClass.primary} disabled={pending} onClick={() => act(() => sendReminder(id), t('done.reminded'))}>
              <BellRing className="h-4 w-4" />
              {t('actions.remind')}
            </button>
          </>
        }
      >
        <p className="text-muted-foreground">{t('confirm.remindBody', { count: reminderCount + 1 })}</p>
      </Modal>

      <Modal
        open={dialog === 'edit'}
        onClose={() => setDialog(null)}
        title={t('confirm.editIssuedTitle')}
        footer={
          <>
            <Link href={`/invoices/new?from=${id}`} className={buttonClass.secondary}>
              <Copy className="h-4 w-4" />
              {t('actions.duplicateToFix')}
            </Link>
            {(documentType === 'invoice' || documentType === 'credit_note') && (
              <button
                type="button"
                className={buttonClass.primary}
                disabled={pending}
                onClick={() => act(() => convert(id, 'credit_note'), t('done.converted'), (doc) => router.push(`/invoices/${doc.id}`))}
              >
                <Repeat2 className="h-4 w-4" />
                {t('actions.convertTo.credit_note')}
              </button>
            )}
            <button
              type="button"
              className={buttonClass.secondary}
              disabled={!editReason.trim()}
              title={editReason.trim() ? undefined : t('confirm.editAnywayNeedsReason')}
              onClick={() => router.push(`/invoices/${id}/edit?issued=1&reason=${encodeURIComponent(editReason.trim())}`)}
            >
              <Pencil className="h-4 w-4" />
              {t('actions.editAnyway')}
            </button>
          </>
        }
      >
        <p className="text-muted-foreground">
          {t('confirm.editIssuedBody')}
          {documentType === 'invoice' && ` ${t('confirm.editIssuedCredit')}`}
        </p>
        {sentAt && <p className="mt-2 rounded-lg bg-warning/10 px-3 py-2 text-sm">{t('correction.editNote', { date: new Date(sentAt).toLocaleDateString(locale) })}</p>}
        {/* Typos and similar: edit in place, but the reason and every change go to the history. */}
        <div className="mt-4 rounded-xl border border-border bg-muted/40 p-3">
          <p className="text-sm font-semibold">{t('confirm.editAnywayTitle')}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t('confirm.editAnywayBody')}</p>
          <textarea
            className={`${inputClass} mt-2 min-h-[4.5rem]`}
            value={editReason}
            maxLength={1000}
            onChange={(e) => setEditReason(e.target.value)}
            placeholder={t('confirm.editAnywayPlaceholder')}
          />
        </div>
      </Modal>

      <Modal
        open={dialog === 'rotate'}
        onClose={() => setDialog(null)}
        title={t('confirm.rotateTitle')}
        footer={
          <>
            <button type="button" className={buttonClass.secondary} onClick={() => setDialog(null)}>
              {t('confirm.back')}
            </button>
            <button type="button" className={buttonClass.danger} disabled={pending} onClick={() => act(() => rotateInvoiceLink(id), t('done.rotated'))}>
              {t('actions.rotateLink')}
            </button>
          </>
        }
      >
        <p className="text-muted-foreground">{t('confirm.rotateBody')}</p>
      </Modal>

      <Modal
        open={dialog === 'cancel'}
        onClose={() => setDialog(null)}
        title={t('confirm.cancelTitle')}
        footer={
          <>
            <button type="button" className={buttonClass.secondary} onClick={() => setDialog(null)}>
              {t('confirm.back')}
            </button>
            {(documentType === 'invoice' || documentType === 'credit_note') && (
              <button
                type="button"
                className={buttonClass.secondary}
                disabled={pending}
                onClick={() => act(() => convert(id, 'credit_note'), t('done.converted'), (doc) => router.push(`/invoices/${doc.id}`))}
              >
                {t('actions.convertTo.credit_note')}
              </button>
            )}
            <button type="button" className={buttonClass.danger} disabled={pending} onClick={() => act(() => cancelInvoice(id), t('done.cancelled'))}>
              {t('actions.cancel')}
            </button>
          </>
        }
      >
        <p className="text-muted-foreground">{t('confirm.cancelBody')}</p>
      </Modal>

      <Modal
        open={dialog === 'delete'}
        onClose={() => setDialog(null)}
        title={t('confirm.deleteTitle')}
        footer={
          <>
            <button type="button" className={buttonClass.secondary} onClick={() => setDialog(null)}>
              {t('confirm.back')}
            </button>
            <button
              type="button"
              className={buttonClass.danger}
              disabled={pending}
              onClick={() => act(() => deleteInvoice(id), t('done.deleted'), () => router.push('/invoices'))}
            >
              <Trash2 className="h-4 w-4" />
              {t('actions.delete')}
            </button>
          </>
        }
      >
        <p className="text-muted-foreground">{t('confirm.deleteBody')}</p>
      </Modal>

      <Modal
        open={dialog === 'template'}
        onClose={() => setDialog(null)}
        title={t('actions.saveTemplate')}
        footer={
          <>
            <button type="button" className={buttonClass.secondary} onClick={() => setDialog(null)}>
              {t('confirm.back')}
            </button>
            <button
              type="button"
              className={buttonClass.primary}
              disabled={pending || !templateName.trim()}
              onClick={() => act(() => saveInvoiceAsTemplate(id, templateName.trim()), t('done.templateSaved'), () => router.push('/invoices/templates'))}
            >
              <BookmarkPlus className="h-4 w-4" />
              {t('confirm.save')}
            </button>
          </>
        }
      >
        <p className="mb-3 text-muted-foreground">{t('confirm.templateBody')}</p>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-muted-foreground">{t('confirm.templateName')}</span>
          <input className={inputClass} value={templateName} maxLength={120} onChange={(e) => setTemplateName(e.target.value)} />
        </label>
      </Modal>

      <Modal
        open={dialog === 'ksef'}
        onClose={() => setDialog(null)}
        title={t('confirm.ksefTitle')}
        footer={
          <>
            <button type="button" className={buttonClass.secondary} onClick={() => setDialog(null)}>
              {t('confirm.back')}
            </button>
            {ksefInvalid ? (
              <button type="button" className={buttonClass.primary} disabled>
                <FileCode2 className="h-4 w-4" />
                {t('confirm.ksefDownload')}
              </button>
            ) : (
              <a
                href={`/api/files/invoices/${id}/ksef${ksefTyped ? `?ksef_number=${encodeURIComponent(ksefTyped)}` : ''}`}
                className={buttonClass.primary}
                onClick={() => setDialog(null)}
              >
                <FileCode2 className="h-4 w-4" />
                {t('confirm.ksefDownload')}
              </a>
            )}
          </>
        }
      >
        <p className="mb-3 text-muted-foreground">{t('confirm.ksefBody')}</p>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-muted-foreground">{t('confirm.ksefNumber')}</span>
          <input
            className={inputClass}
            value={ksefNumber}
            maxLength={40}
            spellCheck={false}
            autoComplete="off"
            aria-invalid={ksefInvalid}
            onChange={(e) => setKsefNumber(e.target.value)}
          />
        </label>
        {ksefInvalid && <p className="mt-2 text-sm text-destructive">{t('confirm.ksefNumberInvalid')}</p>}
      </Modal>

      {peppol && (
        <Modal
          open={dialog === 'peppol'}
          onClose={() => setDialog(null)}
          title={t('peppolSend.title')}
          footer={
            <>
              <button type="button" className={buttonClass.secondary} onClick={() => setDialog(null)}>
                {t('confirm.back')}
              </button>
              {peppol.registration === 'registered' ? (
                <button
                  type="button"
                  className={buttonClass.primary}
                  disabled={pending || peppolLive}
                  onClick={() => act(() => sendViaPeppol(id), (data) => t('peppolSend.done', { status: data.current ? peppolStatusText(data.current.status) : '' }))}
                >
                  <Network className="h-4 w-4" />
                  {t('peppolSend.send')}
                </button>
              ) : (
                canRegisterPeppol &&
                peppol.participantId && (
                  <button
                    type="button"
                    className={buttonClass.primary}
                    disabled={pending}
                    onClick={() => act(() => registerPeppol(), (data) => (data.participant.status === 'registered' ? t('peppolSend.registered') : t('peppolSend.registerPending')))}
                  >
                    {peppol.registration === 'pending' ? t('peppolSend.registerAgain') : t('peppolSend.register')}
                  </button>
                )
              )}
            </>
          }
        >
          <div className="space-y-3 text-sm">
            {peppol.current && (
              <p>
                <span className="font-semibold">{t('peppolSend.statusLabel')}: </span>
                {peppolStatusText(peppol.current.status)}
                {peppol.current.statusReason && <span className="text-muted-foreground"> ({peppolReasonText(peppol.current.statusReason)})</span>}
                <span className="block text-xs text-muted-foreground">{t('peppolSend.receiver', { id: peppol.current.receiverParticipantId })}</span>
              </p>
            )}
            {peppol.registration === 'registered' ? (
              <p className="text-muted-foreground">{peppolLive ? t('peppolSend.alreadySent') : t('peppolSend.body')}</p>
            ) : !peppol.participantId ? (
              <p className="text-muted-foreground">{t('peppolSend.idMissing')}</p>
            ) : (
              <>
                <p className="text-muted-foreground">{t('peppolSend.notRegistered', { id: peppol.participantId })}</p>
                {peppol.registration === 'pending' && peppol.actionUrl && (
                  <a href={peppol.actionUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
                    <ExternalLink className="h-4 w-4" />
                    {t('peppolSend.verify')}
                  </a>
                )}
                {!canRegisterPeppol && <p className="text-muted-foreground">{t('peppolSend.askOwner')}</p>}
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}

/**
 * Secondary actions behind one button, so the toolbar keeps a single primary
 * action. A click on any entry closes it, as does a click elsewhere or Escape.
 */
function MoreMenu({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  // Opens to the right of the button unless that would run off a phone screen.
  const [alignRight, setAlignRight] = useState(false);
  useEffect(() => {
    const close = (event: Event) => {
      const el = ref.current;
      if (el?.open && !(event.target instanceof Node && el.contains(event.target))) el.open = false;
    };
    const esc = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && ref.current?.open) ref.current.open = false;
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
    };
  }, []);
  return (
    <details
      ref={ref}
      className="group relative"
      onToggle={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        if (event.currentTarget.open) setAlignRight(box.left + 240 > document.documentElement.clientWidth - 8);
      }}
    >
      <summary className={`${buttonClass.secondary} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
        {label}
        <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
      </summary>
      <div
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest('a,button') && ref.current) ref.current.open = false;
        }}
        className={`absolute ${alignRight ? 'right-0' : 'left-0'} z-20 mt-1 w-60 max-w-[calc(100vw-2rem)] space-y-0.5 rounded-xl border border-border bg-card p-1.5 shadow-lg anim-pop`}
      >
        {children}
      </div>
    </details>
  );
}
