import type { Metadata } from 'next';
import { isSealed, SEALED_BUYER_SNAPSHOT_FIELDS } from '@faktur/cz-compliance';
import { ConfidentialText } from '@/components/vault/confidential-text';
import { ConfidentialJoin } from '@/components/vault/confidential-join';
import { SealedItemAmount, SealedTotal, SealedTotalsBlock, SealedCustomField } from '@/components/vault/sealed-amounts';
import { SealButton } from '@/components/vault/seal-button';
import { SealedPaymentsPanel } from '@/components/vault/sealed-payments-panel';
import { ServerViewPanel } from '@/components/vault/server-view-panel';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { AlertTriangle, ArrowLeft, ArrowDownLeft, Lock, Building2, CheckCircle2, ChevronDown, ExternalLink, FileText, History, Link2, Wallet, XCircle } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { Link, redirect } from '@/i18n/navigation';
import { AuditLogList } from '@/components/audit-log-list';
import { Banner } from '@/components/banner';
import { InfoHint } from '@/components/info-hint';
import { fetchAuditLog, type AuditPage } from '@/lib/audit';
import { NetEstimate } from '@/components/net-estimate';
import { displayCustomField, documentVars } from '@/lib/custom-fields';
import { canManage, fetchCanWrite, fetchHasTeam, fetchMyRole, fetchTaxModelAccess, fetchTenant, taxCountryOf, type BuyerDetailsField } from '@/lib/tenant';
import { apiFetch, ApiError, NotSignedInError } from '@/lib/api-client';
import { MARKETPLACE_NAMES, type MarketplaceId } from '../../settings/marketplaces/types';
import {
  buyerDetailsState,
  displayStatus,
  formatDate,
  formatTime,
  fxLabelOf,
  formatMoney,
  rateQuote,
  STATUS_BADGE_CLASSES,
  type InvoiceDetail
} from '@/lib/invoice-ui';
import { providerPayment, type BankTransaction } from '@/lib/bank-ui';
import { cn } from '@/lib/utils';
import { countryFeatures, homeCurrencyForCountry, isLegacyCountry, lawUrl } from '@faktur/cz-compliance';
import { AttachmentsPanel, type Attachment } from './attachments-panel';
import { InvoiceActions } from './invoice-actions';
import { loadPeppol } from './peppol-data';
import { InvoiceLockBar, UnlockInvoice } from './invoice-lock';
import { RecordLock } from '@/components/record-lock';
import { mayChangeLock } from '@/lib/record-lock';
import { auth } from '@/auth';
import { partyIdLabeler } from '@/lib/country-ui';
import { BuyerDetailsRequest } from './buyer-details-request';
import { PublicLinkPanel } from './public-link-panel';
import { PartnerSplit } from './partner-split';

/** A rule reference such as "§29/1c ZDPH", linked to the law text when lawUrl knows it. */
function LawRef({ rule }: { rule?: string }) {
  if (!rule) return null;
  const href = lawUrl(rule);
  const cls = 'font-mono text-xs opacity-70';
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={cn(cls, 'underline underline-offset-2 hover:opacity-100')}>
      {rule}
    </a>
  ) : (
    <span className={cls}>{rule}</span>
  );
}

type MarketplaceOrderInfo = { marketplace: MarketplaceId; externalOrderId: string; reviewReasons: string[]; uploadStatus: string };
type CheckIssue = { scheme: 'law' | 'peppol'; rule?: string; field: string; code: string; severity: 'error' | 'warning' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('doc');
  return { title: t('detailTitle') };
}

export default async function InvoiceDetailPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  if (!UUID.test(params.id)) notFound();
  const locale = await getLocale();
  const t = await getTranslations('doc');
  const tStatus = await getTranslations('invoices.status');
  const tBuyer = await getTranslations('invoices.buyerDetails');
  const tProfileOrder = await getTranslations('invoices.profileOrder');
  const tMarketplace = await getTranslations('settings.marketplaces');
  const tGloss = await getTranslations('glossary');
  const tServer = await getTranslations('vault.serverView');

  let detail: InvoiceDetail;
  let attachments: Attachment[] | null = null;
  let history: AuditPage | null = null;
  let lastEdit: AuditPage | null = null;
  let companyVars: { key: string; value: string }[] = [];
  let homeCountry: string | undefined;
  let defaultRequired: BuyerDetailsField[] = ['email', 'ico'];
  try {
    let tenant;
    [detail, attachments, tenant, history, lastEdit] = await Promise.all([
      apiFetch<InvoiceDetail>(`/api/v1/invoices/${params.id}/detail`),
      apiFetch<Attachment[]>(`/api/v1/invoices/${params.id}/attachments`).catch(() => null),
      fetchTenant().catch(() => null),
      fetchAuditLog({ entityType: 'invoice', entityId: params.id, limit: 10 }),
      fetchAuditLog({ entityType: 'invoice', entityId: params.id, action: 'edited_issued', limit: 1 })
    ]);
    companyVars = (tenant?.templateVars ?? []).map((v) => ({ key: v.key, value: v.value }));
    homeCountry = taxCountryOf(tenant);
    if (tenant?.buyerDetailsRequired) defaultRequired = tenant.buyerDetailsRequired;
  } catch (error) {
    if (error instanceof NotSignedInError) redirect({ href: '/login', locale });
    if (error instanceof ApiError && error.status === 404) notFound();
    if (error instanceof ApiError && error.status === 423) return <UnlockInvoice />;
    return (
      <Banner tone="err" title={t('loadError')} className="mt-6">
        <span className="font-mono text-xs">{String(error instanceof Error ? error.message : error)}</span>
      </Banner>
    );
  }

  const { invoice, contact, items, totals, parent, children } = detail;
  // The bank or PayPal line that paid it: the payer's message and the provider's id live there.
  // A member without access to the bank gets a 403 and simply no card.
  const payments =
    invoice.status === 'paid'
      ? (
          await apiFetch<BankTransaction[]>(`/api/v1/bank-reconciliation/transactions?invoiceId=${invoice.id}`).catch(() => [] as BankTransaction[])
        ).filter((p) => p.matchedInvoiceId === invoice.id)
      : [];
  // Asking the customer for their details changes the draft, so a read-only member doesn't get the box.
  const canEdit = await fetchCanWrite('invoices');
  const myRole = await fetchMyRole().catch(() => null);
  const canLock = canManage(myRole);
  // A one-person company has nobody to lock a document from.
  const team = await fetchHasTeam();
  const myId = (await auth())?.user?.id;
  const canPrivate = mayChangeLock(myRole, myId, {
    person: invoice.createdByUserId ?? null,
    accessLock: invoice.accessLock ?? null,
    accessLockUserId: invoice.accessLockUserId ?? null
  });
  // The partner split is "Po zdanění" data: owners, admins and linked partners (the backend refuses others).
  const partners = (await fetchTaxModelAccess())?.model?.partners ?? [];
  // The buyer as printed on the document (issue-date snapshot); older backends send only `contact`.
  const buyer = detail.buyer ?? contact;
  const tEditor = await getTranslations('contacts.editor');
  const idLabel = partyIdLabeler(homeCountry ?? 'CZ', locale, { ico: tEditor('companyId'), dic: tEditor('vatId') });
  // Mandatory-content check (CZ/SK law; Peppol for an issued invoice to a foreign buyer).
  const checkIssues =
    invoice.status !== 'cancelled'
      ? await apiFetch<{ issues: CheckIssue[] }>(`/api/v1/invoices/${params.id}/check`)
          .then((r) => r.issues)
          .catch(() => [])
      : [];
  const lawIssues = checkIssues.filter((i) => i.scheme === 'law');
  // The marketplace order behind the invoice: where it came from and what the import left to check.
  const marketplaceOrder =
    invoice.source === 'marketplace'
      ? await apiFetch<MarketplaceOrderInfo | null>(`/api/v1/marketplaces/invoice/${invoice.id}`).catch(() => null)
      : null;
  // A draft without a customer: the "fill in" box offers sending the link or picking a contact right there.
  const customerMissing =
    (invoice.status === 'draft' || invoice.status === 'pending_review') &&
    invoice.documentType !== 'credit_note' &&
    !invoice.buyerDetailsToken &&
    lawIssues.some((i) => i.code === 'customerMissing');
  const peppolIssues = checkIssues.filter((i) => i.scheme === 'peppol');
  const peppolSealed = peppolIssues.some((i) => i.code === 'sealed');
  const money = (n: number) => formatMoney(n, invoice.currency, locale);
  // The customer has an older copy: edited in place after the last send.
  const editedAt = lastEdit?.items[0]?.createdAt;
  // "Důvěrný režim": the server can't print, attach or send what it can't read.
  const texts = [invoice.noteAbove, invoice.noteBelow, invoice.internalNote, ...items.map((item) => item.description)];
  // The internal note is never printed, so only the printed texts count here (apps/backend/src/vault/sealed.ts).
  // An encrypted buyer (contacts in "Důvěrný režim") is printed too: on a draft it comes from the live contact.
  const snapshot = invoice.buyerSnapshot ?? null;
  const buyerTexts = snapshot
    ? [snapshot.legalName, snapshot.addressStreet, snapshot.addressCity, snapshot.addressPostalCode]
    : [contact?.legalName, contact?.addressStreet, contact?.addressCity, contact?.addressPostalCode];
  // Category "amounts": the server sent placeholders; every number below is opened in the browser.
  const amountsSealed = Boolean(detail.amountsSealed);
  const encAmounts = invoice.encAmounts ?? null;
  // Only the card opt-in of a sealed document needs to know whether cards are on.
  const cardsEnabled =
    amountsSealed && invoice.status === 'issued'
      ? await apiFetch<{ enabled: boolean; connected: boolean }>('/api/v1/tenants/me/card-payments')
          .then((s) => s.enabled && s.connected)
          .catch(() => false)
      : false;
  const confidential =
    amountsSealed || [invoice.noteAbove, invoice.noteBelow, invoice.buyerContactPerson, ...buyerTexts, ...items.map((item) => item.description)].some(isSealed);
  // Peppol is offered only where this deployment has a provider and the
  // company's country is one we can send for; a sealed document never goes.
  const peppol =
    invoice.invoiceNumber && !confidential && (invoice.documentType === 'invoice' || invoice.documentType === 'credit_note')
      ? await loadPeppol(invoice.id)
      : null;
  // The browser opens these to put the document key into the client link (components/vault/client-link.tsx).
  // Only a snapshot can be re-keyed: a draft without one follows the live contact.
  const sealedBuyer = snapshot
    ? Object.fromEntries(SEALED_BUYER_SNAPSHOT_FIELDS.filter((f) => isSealed(snapshot[f])).map((f) => [f, snapshot[f] as string]))
    : {};
  const sealedDoc = confidential
    ? {
        noteAbove: invoice.noteAbove ?? null,
        noteBelow: invoice.noteBelow ?? null,
        items: items.map((item) => ({ id: item.id, description: item.description })),
        buyer: sealedBuyer,
        buyerContactPerson: isSealed(invoice.buyerContactPerson) ? invoice.buyerContactPerson : null,
        encAmounts,
        itemAmounts: items.filter((item) => isSealed(item.encAmounts)).map((item) => ({ id: item.id, encAmounts: item.encAmounts as string }))
      }
    : null;
  const hasPlainText = texts.some((text) => Boolean(text?.trim()) && !isSealed(text));
  const editedAfterSend = Boolean(invoice.sentAt && editedAt && invoice.status !== 'cancelled' && Date.parse(editedAt) > Date.parse(invoice.sentAt));
  // The buyer-details box below already says "waiting"/"submitted", so the status line skips it then.
  const buyerState = buyerDetailsState(invoice);
  const buyerBoxShown =
    canEdit && invoice.documentType !== 'credit_note' && Boolean(invoice.buyerDetailsToken || (invoice.buyerDetailsSubmittedAt && invoice.buyerDetailsOutcome));
  const status = displayStatus(invoice);
  const statusLabel = status === 'overdue' ? t('overdue') : tStatus(status);
  const title = invoice.invoiceNumber
    ? `${t(`type.${invoice.documentType}`)} ${invoice.invoiceNumber}`
    : t('draftOf', { type: t(`type.${invoice.documentType}`) });

  // Same maths as the PDF (lib/custom-fields mirrors the backend).
  const docVars = documentVars(invoice.customFields, totals, invoice.amountPaid, companyVars, money);
  const amountVars: Record<string, string> = { ...Object.fromEntries(companyVars.map((v) => [v.key, v.value])), ...docVars.formatted };
  const customFieldText = (f: NonNullable<typeof invoice.customFields>[number]) =>
    displayCustomField(f, docVars.numbers, money, (v) => v.replace(/\{([a-z0-9_]+)\}/g, (m, k: string) => amountVars[k] ?? m));

  // Net proceeds after provider fees and conversion, in the home currency at the invoice's rate.
  const home = homeCurrencyForCountry(homeCountry);
  const rate = invoice.currency === home ? 1 : Number(invoice.exchangeRate) || 0;
  const quote = rate > 0 && invoice.currency !== home ? rateQuote(rate, invoice.currency, home) : null;
  const fx = fxLabelOf(invoice);
  const received = invoice.status === 'paid' ? totals.totalWithVat : Number(invoice.amountPaid ?? 0);
  const fees = Number(invoice.paymentFees ?? 0);
  const receivedCzk = invoice.receivedCzk == null ? null : Number(invoice.receivedCzk);
  const showNet = received > 0 && rate > 0 && (fees > 0 || receivedCzk != null || invoice.currency !== home);
  const czk = (n: number) => formatMoney(n, home, locale);
  const grossCzk = received * rate;
  const expectedCzk = (received - fees) * rate;
  const netCzk = receivedCzk ?? expectedCzk;
  const fxDiff = receivedCzk == null ? null : receivedCzk - expectedCzk;
  // What the payment lost to the provider and to the conversion, each back in the invoice currency for "Zůstane vám".
  const netFees = showNet ? fees : 0;
  const fxLoss = showNet && fxDiff != null ? -fxDiff / rate : 0;
  // PayPal's own rate, once it converted the payment (what came out over what went in after the fee).
  const realQuote = receivedCzk != null && quote && received - fees > 0 ? rateQuote(receivedCzk / (received - fees), invoice.currency, home) : null;
  // Paid into PayPal in a foreign currency and still sitting on that balance: no home amount exists yet.
  const held = receivedCzk == null ? payments.filter((p) => p.externalId?.startsWith('paypal:') && p.currency !== home && !(p.netCurrency === home && p.netAmount)) : [];
  const heldAmount = held.reduce((sum, p) => sum + Number(p.amount) - Math.abs(Number(p.fee ?? 0)), 0);
  // PayPal converted the held balance later (a withdrawal): the rate gap is then the cost of that conversion.
  const convertedAt = receivedCzk == null ? null : payments.map((p) => p.netAt).filter((d): d is string => Boolean(d)).sort().at(-1) ?? null;

  const facts: [string, string | null][] = [
    [t('fields.issueDate'), formatDate(invoice.issueDate, locale)],
    [t('fields.taxableSupplyDate'), formatDate(invoice.taxableSupplyDate ?? invoice.issueDate, locale)],
    [t('fields.dueDate'), formatDate(invoice.dueDate, locale)],
    [t('fields.paymentMethod'), invoice.paymentMethodLabel || t(`payment.${invoice.paymentMethod}`)],
    [t('fields.variableSymbol'), invoice.variableSymbol],
    [t('fields.constantSymbol'), invoice.constantSymbol],
    [t('fields.specificSymbol'), invoice.specificSymbol],
    [t('fields.orderNumber'), invoice.orderNumber],
    [t('fields.paidAt'), formatDate(invoice.paidAt, locale)],
    [t('fields.eetPok'), invoice.eetPok ?? null],
    [t('fields.sentAt'), formatDate(invoice.sentAt, locale)]
  ];
  // How many times the customer opened the shared link: one row instead of a card of its own.
  if (invoice.status !== 'draft' && invoice.status !== 'pending_review') {
    const last = invoice.publicLastViewedAt ?? invoice.publicFirstViewedAt;
    facts.push([
      t('views.opened'),
      invoice.publicViewCount > 0
        ? [t('views.times', { count: invoice.publicViewCount }), last && new Date(last).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })].filter(Boolean).join(' · ')
        : t('views.notYet')
    ]);
  }

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/invoices" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary">
        <ArrowLeft className="h-4 w-4" />
        {t('backToList')}
      </Link>

      <div className="mt-3">
        <InvoiceLockBar id={invoice.id} locked={Boolean(invoice.lockedAt)} canLock={canLock} canPrivate={canPrivate} team={team} />
        <RecordLock kind="invoice" id={invoice.id} level={invoice.accessLock ?? null} canChange={canPrivate} team={team} anchorId="invoice-privacy" />
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          {/* One status line: state first, then type, the date that matters and where it came from. */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            <span title={tGloss(`status.${status}`)} className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', STATUS_BADGE_CLASSES[status])}>{statusLabel}</span>
            <span title={tGloss(`type.${invoice.documentType}`)}>{t(`type.${invoice.documentType}`)}</span>
            {(invoice.status === 'paid' ? invoice.paidAt : invoice.dueDate) && (
              <>
                <span aria-hidden>·</span>
                <span className={cn(invoice.isOverdue && invoice.status !== 'paid' && 'font-medium text-destructive')}>
                  {invoice.status === 'paid' ? t('fields.paidAt') : t('fields.dueDate')} {formatDate(invoice.status === 'paid' ? invoice.paidAt : invoice.dueDate, locale)}
                </span>
              </>
            )}
            {invoice.isOverdue && invoice.reminderCount > 0 && (
              <>
                <span aria-hidden>·</span>
                <span>{t('remindersSent', { count: invoice.reminderCount, date: formatDate(invoice.lastReminderSentAt, locale) ?? '' })}</span>
              </>
            )}
            {invoice.source === 'profile_order' && (
              <>
                <span aria-hidden>·</span>
                <span>{tProfileOrder('badge')}</span>
              </>
            )}
            {marketplaceOrder && (
              <>
                <span aria-hidden>·</span>
                <span>{tMarketplace('invoiceSource', { marketplace: MARKETPLACE_NAMES[marketplaceOrder.marketplace], order: marketplaceOrder.externalOrderId })}</span>
              </>
            )}
            {buyerState && !buyerBoxShown && (
              <>
                <span aria-hidden>·</span>
                <span className={buyerState === 'waiting' ? 'text-warning' : 'text-success'}>{tBuyer(`badge.${buyerState}`)}</span>
              </>
            )}
          </div>
          <h1 className="mt-2 break-words text-2xl font-extrabold tracking-tight">{title}</h1>
          {contact && <p className="mt-1 break-words text-muted-foreground"><ConfidentialText value={buyer?.legalName ?? contact.legalName} /></p>}
        </div>
        <div className="sm:text-right">
          <div className="text-xs uppercase tracking-wide text-muted-foreground">{t('totalDue')}</div>
          <div className="text-3xl font-extrabold tabular-nums">
            {amountsSealed ? <SealedTotal cipher={encAmounts} currency={invoice.currency} /> : <span className="amount">{money(totals.totalWithVat)}</span>}
          </div>
          {!amountsSealed && invoice.status === 'issued' && Number(invoice.amountPaid ?? 0) > 0 && (
            <div className="mt-1 text-sm">
              <span className="font-semibold text-success"><span className="amount">{t('partial.paid', { amount: money(Number(invoice.amountPaid)) })}</span></span>
              <span className="text-muted-foreground"> · <span className="amount">{t('partial.remaining', { amount: money(Math.max(0, totals.totalWithVat - Number(invoice.amountPaid))) })}</span></span>
            </div>
          )}
          {!amountsSealed && home === 'CZK' && invoice.documentType !== 'credit_note' && totals.totalWithoutVat > 0 && <NetEstimate base={totals.totalWithoutVat} currency={invoice.currency} czkRate={rate} fees={netFees} fxLoss={fxLoss} />}
          {/* Only what the report counts: invoices and credit notes. */}
          {partners.length >= 2 && (invoice.documentType === 'invoice' || invoice.documentType === 'credit_note') && (
            <PartnerSplit id={invoice.id} number={invoice.invoiceNumber ?? title} partners={partners} initial={invoice.partnerShares ?? null} readOnly={!canEdit} />
          )}
        </div>
      </div>

      <div className="mt-5">
        <InvoiceActions
          id={invoice.id}
          documentType={invoice.documentType}
          status={invoice.status}
          numbered={Boolean(invoice.invoiceNumber)}
          hasEmail={Boolean(contact?.email)}
          publicLink={detail.links?.public ?? invoice.publicToken}
          defaultTemplateName={contact && !isSealed(contact.legalName) ? contact.legalName : title}
          overdue={invoice.isOverdue}
          reminderCount={invoice.reminderCount}
          total={totals.totalWithVat}
          amountPaid={Number(invoice.amountPaid ?? 0)}
          currency={invoice.currency}
          home={home}
          sentAt={invoice.sentAt}
          editedAfterSend={editedAfterSend}
          hasCustomer={Boolean(contact)}
          confidential={confidential}
          encryptedAttachments={(attachments ?? []).filter((a) => a.encMeta && a.sendWithEmail).map((a) => ({ id: a.id, encMeta: a.encMeta! }))}
          sealedDoc={sealedDoc}
          amountsSealed={amountsSealed}
          isdoc={countryFeatures(homeCountry ?? 'CZ').isdoc}
          ksef={countryFeatures(homeCountry ?? 'CZ').ksefFile}
          xrechnung={countryFeatures(homeCountry ?? 'CZ').xrechnung}
          hybridPdf={countryFeatures(homeCountry ?? 'CZ').hybridPdf}
          taxCountry={homeCountry}
          peppol={peppol}
        />
        {amountsSealed && encAmounts && invoice.documentType !== 'credit_note' && (
          <SealedPaymentsPanel
            invoiceId={invoice.id}
            encAmounts={encAmounts}
            currency={invoice.currency}
            status={invoice.status}
            cardAmount={invoice.cardAmount != null ? Number(invoice.cardAmount) : null}
            cardsEnabled={cardsEnabled}
            canEdit={canEdit}
          />
        )}
        {/* "Zašifrovat": only while some text of this document is still plain. */}
        {hasPlainText && <SealButton scope={{ kind: 'invoice', invoiceId: invoice.id }} compact className="mt-2" country={homeCountry ?? 'CZ'} />}
        {invoice.invoiceNumber && detail.links?.public && (
          <PublicLinkPanel
            id={invoice.id}
            link={detail.links.public}
            defaultLink={detail.links.publicDefault ?? detail.links.public}
            slug={invoice.publicSlug ?? null}
            sealedDoc={sealedDoc}
          />
        )}
        {canEdit && (invoice.status === 'draft' || invoice.status === 'pending_review') && invoice.documentType !== 'credit_note' && (
          <BuyerDetailsRequest
            id={invoice.id}
            token={invoice.buyerDetailsToken ? (detail.links?.buyerDetails ?? invoice.buyerDetailsToken) : null}
            submittedAt={invoice.buyerDetailsSubmittedAt ?? null}
            submittedLabel={formatDate(invoice.buyerDetailsSubmittedAt, locale)}
            email={invoice.buyerDetailsEmail ?? null}
            autoIssue={Boolean(invoice.buyerDetailsAutoIssue)}
            outcome={invoice.buyerDetailsOutcome ?? null}
            contactEmail={contact?.email ?? null}
            required={invoice.buyerDetailsRequired ?? defaultRequired}
            defaultRequired={defaultRequired}
            hideStart={customerMissing}
            country={homeCountry}
          />
        )}
      </div>

      {invoice.source === 'profile_order' && invoice.status === 'pending_review' && (
        <Banner tone="info" className="mt-4">
          {tProfileOrder('banner')}
        </Banner>
      )}
      {marketplaceOrder && invoice.status === 'pending_review' && (
        <Banner tone={marketplaceOrder.reviewReasons.length ? 'warn' : 'info'} title={tMarketplace('invoiceBanner')} className="mt-4">
          {marketplaceOrder.reviewReasons.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-5">
              {marketplaceOrder.reviewReasons.map((r) => (
                <li key={r}>{tMarketplace.has(`reasons.${r}`) ? tMarketplace(`reasons.${r}`) : r}</li>
              ))}
            </ul>
          )}
        </Banner>
      )}
      {marketplaceOrder && marketplaceOrder.uploadStatus === 'failed' && (
        <Banner tone="warn" className="mt-4">
          {tMarketplace('uploadFailedBanner', { marketplace: MARKETPLACE_NAMES[marketplaceOrder.marketplace] })}
        </Banner>
      )}
      {invoice.source.startsWith('ai_') && invoice.status === 'pending_review' && (
        <Banner tone="warn" className="mt-4">
          {t('aiDisclaimer')}
        </Banner>
      )}
      {lawIssues.length > 0 && (
        <Banner
          tone={lawIssues.some((i) => i.severity === 'error') ? 'warn' : 'info'}
          title={t(invoice.invoiceNumber ? 'requirements.titleIssued' : 'requirements.title')}
          className="mt-4"
        >
          <ul className="list-disc space-y-0.5 pl-5">
            {lawIssues.map((i) => (
              <li key={`${i.rule}-${i.field}-${i.code}`}>
                {t(`peppol.field.${i.field}`)}: {t(`requirements.code.${i.code}`)} <LawRef rule={i.rule} />
              </li>
            ))}
          </ul>
          {canEdit && customerMissing && (
            <BuyerDetailsRequest
              variant="inline"
              id={invoice.id}
              token={null}
              submittedAt={null}
              submittedLabel={null}
              email={null}
              autoIssue={false}
              outcome={null}
              contactEmail={null}
              required={defaultRequired}
              country={homeCountry}
              defaultRequired={defaultRequired}
            />
          )}
        </Banner>
      )}
      {peppolSealed ? (
        // Důvěrný režim: no rule list, the document can't go over Peppol at all.
        <Banner tone="info" className="mt-4" title={t('peppol.sealedTitle')}>
          <p className="text-muted-foreground">{t('peppol.sealed')}</p>
        </Banner>
      ) : peppolIssues.length > 0 && (
        <Banner tone={peppolIssues.some((i) => i.severity === 'error') ? 'warn' : 'info'} className="mt-4">
          {/* Not the `title` prop: Banner wraps that in a <p>, which can't hold the hint's block markup. */}
          <InfoHint hint={t(isLegacyCountry(homeCountry ?? 'CZ') ? 'peppol.intro' : 'peppol.introGeneric')}>
            <span className="font-semibold">{t('peppol.title')}</span>
          </InfoHint>
          <ul className="mt-1 list-disc text-muted-foreground space-y-0.5 pl-5">
            {peppolIssues.map((i) => (
              <li key={`${i.rule}-${i.field}-${i.code}`}>
                {t(`peppol.field.${i.field}`)}: {t(`peppol.code.${i.code}`)} <span className="font-mono text-xs opacity-70">{i.rule}</span>
              </li>
            ))}
          </ul>
        </Banner>
      )}

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section className="min-w-0 rounded-xl border border-border bg-card p-4 lg:col-span-2">
          {invoice.noteAbove && <p className="mb-4 whitespace-pre-line text-sm text-muted-foreground"><ConfidentialText value={invoice.noteAbove} /></p>}
          {/* Phones: one block per item instead of a table that scrolls sideways. */}
          <ul className="divide-y divide-border/60 text-sm sm:hidden">
            {items.map((item) => (
              <li key={item.id} className="py-2.5 first:pt-0">
                <div className="flex justify-between gap-3">
                  <ConfidentialText value={item.description} className="min-w-0 break-words" />
                  <span className="shrink-0 font-semibold tabular-nums">
                    {isSealed(item.encAmounts) ? (
                      <SealedItemAmount cipher={item.encAmounts} currency={invoice.currency} field="line" />
                    ) : (
                      <span className="amount">{money(item.lineTotalWithoutVat)}</span>
                    )}
                  </span>
                </div>
                <div className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                  {isSealed(item.encAmounts) ? (
                    <SealedItemAmount cipher={item.encAmounts} currency={invoice.currency} field="summary" unit={item.unit} />
                  ) : (
                    <>
                      {Number(item.quantity).toLocaleString(locale)} {item.unit ?? ''} × {money(Number(item.unitPrice))}
                      {Number(item.discountPercent) ? ` · ${t('items.discount')} ${Number(item.discountPercent)} %` : ''}
                      {item.vatRate === null ? '' : ` · ${t('items.vat')} ${Number(item.vatRate)} %`}
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 pr-2 font-medium">{t('items.description')}</th>
                  <th className="px-2 py-2 text-right font-medium">{t('items.quantity')}</th>
                  <th className="px-2 py-2 text-right font-medium">{t('items.unitPrice')}</th>
                  <th className="px-2 py-2 text-right font-medium">{t('items.discount')}</th>
                  <th className="px-2 py-2 text-right font-medium">{t('items.vat')}</th>
                  <th className="py-2 pl-2 text-right font-medium">{t('items.total')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) =>
                  isSealed(item.encAmounts) ? (
                    <tr key={item.id} className="border-b border-border/60 last:border-b-0">
                      <td className="py-2.5 pr-2"><ConfidentialText value={item.description} /></td>
                      <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums">
                        <SealedItemAmount cipher={item.encAmounts} currency={invoice.currency} field="quantity" unit={item.unit} />
                      </td>
                      <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums">
                        <SealedItemAmount cipher={item.encAmounts} currency={invoice.currency} field="unitPrice" />
                      </td>
                      <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums text-muted-foreground">
                        <SealedItemAmount cipher={item.encAmounts} currency={invoice.currency} field="discount" />
                      </td>
                      <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums text-muted-foreground">
                        <SealedItemAmount cipher={item.encAmounts} currency={invoice.currency} field="vat" />
                      </td>
                      <td className="whitespace-nowrap py-2.5 pl-2 text-right font-semibold tabular-nums">
                        <SealedItemAmount cipher={item.encAmounts} currency={invoice.currency} field="line" />
                      </td>
                    </tr>
                  ) : (
                  <tr key={item.id} className="border-b border-border/60 last:border-b-0">
                    <td className="py-2.5 pr-2"><ConfidentialText value={item.description} /></td>
                    <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums">
                      {Number(item.quantity).toLocaleString(locale)} {item.unit ?? ''}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums"><span className="amount">{money(Number(item.unitPrice))}</span></td>
                    <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums text-muted-foreground">
                      {Number(item.discountPercent) ? `${Number(item.discountPercent)} %` : '–'}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums text-muted-foreground">
                      {item.vatRate === null ? '–' : `${Number(item.vatRate)} %`}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pl-2 text-right font-semibold tabular-nums"><span className="amount">{money(item.lineTotalWithoutVat)}</span></td>
                  </tr>
                  )
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex justify-end">
            <dl className="w-full max-w-xs space-y-1 text-sm">
              {amountsSealed ? <SealedTotalsBlock cipher={encAmounts} currency={invoice.currency} /> : <>
              {totals.byRate.map((r) => (
                <div key={r.vatRatePercent} className="flex justify-between text-muted-foreground">
                  <dt>{t('vatAt', { rate: r.vatRatePercent })}</dt>
                  <dd className="tabular-nums">
                    <span className="amount">{money(r.totalWithoutVat)} + {money(r.vatAmount)}</span>
                  </dd>
                </div>
              ))}
              <div className="flex justify-between border-t border-border pt-1">
                <dt>{t('withoutVat')}</dt>
                <dd className="tabular-nums"><span className="amount">{money(totals.totalWithoutVat)}</span></dd>
              </div>
              <div className="flex justify-between">
                <dt>{t('vatTotal')}</dt>
                <dd className="tabular-nums"><span className="amount">{money(totals.totalVat)}</span></dd>
              </div>
              <div className="flex justify-between text-base font-extrabold">
                <dt>{t('totalDue')}</dt>
                <dd className="tabular-nums"><span className="amount">{money(totals.totalWithVat)}</span></dd>
              </div>
              </>}
            </dl>
          </div>
          {quote && !amountsSealed && (
            <p className="mt-3 text-right text-xs text-muted-foreground">
              <span className="amount">{fx.kind === 'hidden'
                ? t('fxHidden', {
                    rate: quote.value.toLocaleString(locale, { maximumFractionDigits: 4 }),
                    pair: quote.pair,
                    home
                  })
                : t('fxLine', {
                    label:
                      fx.kind === 'on'
                        ? t('fxLabelOn', { date: formatDate(fx.date, locale) ?? fx.date })
                        : fx.kind === 'ecb'
                          ? t('fxLabelEcbOn', { date: formatDate(fx.date, locale) ?? fx.date })
                          : fx.kind === 'ecbCross'
                          ? t('fxLabelEcbCrossOn', { date: formatDate(fx.date, locale) ?? fx.date })
                          : fx.kind === 'bank'
                          ? t('fxLabelBankOn', { bank: fx.bank, date: formatDate(fx.date, locale) ?? fx.date })
                          : fx.kind === 'bankMonth'
                          ? t('fxLabelBankMonth', { bank: fx.bank, month: fx.month })
                          : fx.kind === 'annual'
                          ? t('fxLabelAnnual', { year: fx.year })
                          : fx.kind === 'manual'
                            ? t('fxLabelManual')
                            : t('fxLabel'),
                    rate: quote.value.toLocaleString(locale, { maximumFractionDigits: 4 }),
                    pair: quote.pair,
                    vat: formatMoney(totals.totalVat * rate, home, locale),
                    total: formatMoney(totals.totalWithVat * rate, home, locale)
                  })}</span>
            </p>
          )}
          {invoice.reverseCharge && <p className="mt-3 text-xs text-muted-foreground">{t('reverseChargeNote')}</p>}
          {invoice.noteBelow && <p className="mt-4 whitespace-pre-line text-sm text-muted-foreground"><ConfidentialText value={invoice.noteBelow} /></p>}
        </section>

        <aside className="min-w-0 space-y-4">
          <section className="rounded-xl border border-border bg-card p-4">
            <h2 className="flex items-center gap-2 text-sm font-bold">
              <Building2 className="h-4 w-4 text-primary" />
              {t('customer')}
            </h2>
            {contact && buyer ? (
              <div className="mt-2 text-sm">
                <Link href={`/contacts/${contact.id}`} className="font-semibold text-primary hover:underline">
                  <ConfidentialText value={buyer.legalName} compact />
                </Link>
                <div className="mt-1 text-muted-foreground">
                  {buyer.addressStreet && <ConfidentialText value={buyer.addressStreet} compact />}
                  {buyer.addressStreet && (buyer.addressPostalCode || buyer.addressCity) && ', '}
                  <ConfidentialJoin parts={[buyer.addressPostalCode, buyer.addressCity]} separator=" " />
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {buyer.ico && <>{idLabel('ico', buyer.addressCountry)} {buyer.ico}</>} {buyer.dic && <>· {idLabel('dic', buyer.addressCountry)} {buyer.dic}</>}
                </div>
                {buyer.email && <div className="mt-1 text-xs text-muted-foreground"><ConfidentialText value={buyer.email} compact /></div>}
                {detail.snapshot?.buyerDiffers && <p className="mt-2 text-xs text-muted-foreground">{t('buyerSnapshotNote')}</p>}
              </div>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">{t('noCustomer')}</p>
            )}
            {detail.snapshot?.sellerDiffers && <p className="mt-2 text-xs text-muted-foreground">{t('sellerSnapshotNote')}</p>}
          </section>

          {showNet && (
            <details className="group rounded-xl border border-border bg-card p-4">
              <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-bold [&::-webkit-details-marker]:hidden">
                <Wallet className="h-4 w-4 text-primary" />
                <span className="flex-1">{t('net.title')}</span>
                <span className="font-extrabold tabular-nums">{czk(netCzk)}</span>
                <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <dl className="mt-3 space-y-1.5 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{t('net.gross')}</dt>
                  <dd className="tabular-nums">{czk(grossCzk)}</dd>
                </div>
                {fees > 0 && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">{t('net.fees')}</dt>
                    <dd className="text-right tabular-nums text-destructive">
                      −{czk(fees * rate)}
                      {invoice.currency !== home && <span className="block text-xs text-muted-foreground"><span className="amount">{money(fees)}</span></span>}
                    </dd>
                  </div>
                )}
                {fxDiff != null && Math.abs(fxDiff) >= 0.01 && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">{t(convertedAt ? 'net.conversion' : 'net.fx')}</dt>
                    <dd className={cn('tabular-nums', fxDiff < 0 ? 'text-destructive' : 'text-success')}>
                      {fxDiff > 0 ? '+' : '−'}
                      {czk(Math.abs(fxDiff))}
                    </dd>
                  </div>
                )}
                <div className="flex justify-between gap-3 border-t border-border pt-1.5 font-bold">
                  <dt>{t('net.net')}</dt>
                  <dd className="tabular-nums">
                    {czk(netCzk)}
                    {grossCzk > 0 && (
                      <span className="ml-1 text-xs font-medium text-muted-foreground">
                        ({((netCzk / grossCzk) * 100).toLocaleString(locale, { maximumFractionDigits: 1 })} %)
                      </span>
                    )}
                  </dd>
                </div>
              </dl>
              {realQuote && quote && (
                <p className="mt-2 text-xs text-muted-foreground">
                  {t('net.rates', {
                    real: realQuote.value.toLocaleString(locale, { maximumFractionDigits: 4 }),
                    invoice: quote.value.toLocaleString(locale, { maximumFractionDigits: 4 }),
                    pair: quote.pair
                  })}
                </p>
              )}
              {convertedAt && <p className="mt-2 text-xs text-muted-foreground">{t('net.converted', { date: formatDate(convertedAt, locale) ?? '', home })}</p>}
              {held.length > 0 ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  <span className="amount">{t('net.held', { amount: formatMoney(heldAmount, held[0]!.currency, locale), home })}</span>
                </p>
              ) : (
                receivedCzk == null && invoice.currency !== home && <p className="mt-2 text-xs text-muted-foreground">{t('net.noReceived', { home })}</p>
              )}
            </details>
          )}

          {payments.map((p) => {
            const provider = providerPayment(p.externalId);
            const rows: [string, ReactNode][] = [
              [t('received.date'), [formatDate(p.transactionDate, locale), formatTime(p.occurredAt, locale)].filter(Boolean).join(' ')],
              [t('received.payer'), p.counterpartyName],
              [t('received.account'), p.counterpartyAccount],
              [t('received.message'), p.message],
              [
                t('received.transactionId'),
                provider && (
                  <a href={provider.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs hover:text-primary">
                    {provider.id}
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  </a>
                )
              ]
            ];
            return (
              <details key={p.id} open className="group rounded-xl border border-border bg-card p-4">
                <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-bold [&::-webkit-details-marker]:hidden">
                  <ArrowDownLeft className="h-4 w-4 text-primary" />
                  <span className="flex-1">{t('received.title')}</span>
                  <span className="font-extrabold tabular-nums"><span className="amount">{formatMoney(Number(p.amount), p.currency, locale)}</span></span>
                  <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
                </summary>
                <dl className="mt-3 space-y-1.5 text-sm">
                  {rows
                    .filter(([, value]) => value)
                    .map(([label, value]) => (
                      <div key={label} className="flex justify-between gap-3">
                        <dt className="shrink-0 text-muted-foreground">{label}</dt>
                        <dd className="min-w-0 break-words text-right font-medium">{value}</dd>
                      </div>
                    ))}
                </dl>
                <Link href={`/bank/${p.id}`} className="mt-3 inline-flex text-xs font-semibold text-primary hover:underline">
                  {t('received.open')}
                </Link>
              </details>
            );
          })}

          <section className="rounded-xl border border-border bg-card p-4">
            <h2 className="flex items-center gap-2 text-sm font-bold">
              <FileText className="h-4 w-4 text-primary" />
              {t('details')}
            </h2>
            <dl className="mt-2 space-y-1.5 text-sm">
              {facts
                .filter(([, value]) => value)
                .map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="min-w-0 text-right font-medium tabular-nums [overflow-wrap:anywhere]">{value}</dd>
                  </div>
                ))}
              {(invoice.customFields ?? []).map((f, i) => (
                <div key={`cf-${i}`} className="flex justify-between gap-3">
                  <dt className="flex items-center gap-1 text-muted-foreground">
                    {f.internal && <Lock className="h-3 w-3 text-warning" aria-label={t('internalField')} />}
                    {f.label}
                  </dt>
                  <dd className="text-right font-medium tabular-nums">
                    {amountsSealed ? (
                      <SealedCustomField field={f} fields={invoice.customFields ?? []} companyVars={companyVars} amountPaid={invoice.amountPaid} cipher={encAmounts} currency={invoice.currency} />
                    ) : (
                      customFieldText(f)
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          {attachments && (
            <AttachmentsPanel
              invoiceId={invoice.id}
              initial={attachments}
              portal={Boolean(invoice.publicToken) && invoice.status !== 'draft' && invoice.status !== 'pending_review'}
            />
          )}

          {invoice.documentType === 'quote' && invoice.status !== 'draft' && invoice.status !== 'pending_review' && (
            <section
              className={cn(
                'rounded-xl border p-4',
                invoice.clientResponse === 'accepted'
                  ? 'border-success/40 bg-success/5'
                  : invoice.clientResponse === 'rejected'
                    ? 'border-destructive/30 bg-destructive/5'
                    : 'border-border bg-card'
              )}
            >
              <h2 className="flex items-center gap-2 text-sm font-bold">
                {invoice.clientResponse === 'rejected' ? (
                  <XCircle className="h-4 w-4 text-destructive" />
                ) : (
                  <CheckCircle2 className={cn('h-4 w-4', invoice.clientResponse ? 'text-success' : 'text-muted-foreground')} />
                )}
                {t('quoteResponse.title')}
              </h2>
              {invoice.clientResponse ? (
                <div className="mt-2 space-y-1 text-sm">
                  <p className="font-medium">
                    {t(invoice.clientResponse === 'accepted' ? 'quoteResponse.accepted' : 'quoteResponse.rejected')}
                  </p>
                  <p className="text-muted-foreground">
                    {invoice.clientResponseName ?? '–'}
                    {invoice.clientRespondedAt
                      ? ` · ${new Date(invoice.clientRespondedAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}`
                      : ''}
                  </p>
                  {invoice.clientResponseNote && (
                    <p className="whitespace-pre-line rounded-md bg-background/60 p-2">{invoice.clientResponseNote}</p>
                  )}
                </div>
              ) : (
                <InfoHint hint={t('quoteResponse.waiting')} className="mt-2" rowClassName="text-sm text-muted-foreground">
                  <span>{t('quoteResponse.waitingShort')}</span>
                </InfoHint>
              )}
            </section>
          )}

          {(parent || children.length > 0) && (
            <section className="rounded-xl border border-border bg-card p-4">
              <h2 className="flex items-center gap-2 text-sm font-bold">
                <Link2 className="h-4 w-4 text-primary" />
                {t('related')}
              </h2>
              <ul className="mt-2 space-y-1.5 text-sm">
                {[...(parent ? [parent] : []), ...children].map((doc) => (
                  <li key={doc.id}>
                    <Link href={`/invoices/${doc.id}`} className="flex justify-between gap-2 hover:text-primary">
                      <span>
                        {t(`type.${doc.documentType}`)} {doc.invoiceNumber ?? t('unnumbered')}
                      </span>
                      <span className="text-muted-foreground">{tStatus(doc.status)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {invoice.internalNote && (
            <section className="rounded-xl border border-warning/40 bg-warning/5 p-4">
              <h2 className="flex items-center gap-2 text-sm font-bold">
                <AlertTriangle className="h-4 w-4 text-warning" />
                {t('fields.internalNote')}
              </h2>
              <p className="mt-2 whitespace-pre-line text-sm"><ConfidentialText value={invoice.internalNote} /></p>
            </section>
          )}

          <ServerViewPanel
            fields={[
              { label: tServer('noteAbove'), value: invoice.noteAbove },
              ...items.map((item, i) => ({ label: tServer('item', { n: i + 1 }), value: item.description })),
              { label: tServer('noteBelow'), value: invoice.noteBelow },
              { label: tServer('internalNote'), value: invoice.internalNote }
            ]}
          />
        </aside>
      </div>

      {/* Historie změn of this document: who issued, edited (with the reason), sent, paid it. */}
      {history && history.items.length > 0 && (
        // Collapsed by default: there when you look for it, not in the way.
        <details className="group mt-6 rounded-xl border border-border bg-card p-4">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-bold [&::-webkit-details-marker]:hidden">
            <History className="h-4 w-4 text-primary" />
            {t('history')}
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
              {history.hasMore ? `${history.items.length}+` : history.items.length}
            </span>
            <ChevronDown className="ml-auto h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
          </summary>
          <div className="mt-3">
            <AuditLogList initial={history} entityType="invoice" entityId={invoice.id} compact />
          </div>
        </details>
      )}
    </div>
  );
}
