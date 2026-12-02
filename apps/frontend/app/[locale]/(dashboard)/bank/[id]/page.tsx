import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { ArrowLeft, ArrowDownLeft, ArrowUpRight, ExternalLink, FileText, ListFilter, Receipt } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { Link, redirect } from '@/i18n/navigation';
import { Banner } from '@/components/banner';
import { InfoHint } from '@/components/info-hint';
import { apiFetch, ApiError, NotSignedInError } from '@/lib/api-client';
import { formatDate, formatMoney, type InvoiceRow } from '@/lib/invoice-ui';
import { providerPayment, rankCandidates, TX_STATUS_CLASSES, type BankTransaction, type BankTransactionDetail } from '@/lib/bank-ui';
import type { Expense } from '@/lib/expense-ui';
import { cn } from '@/lib/utils';
import { TransactionActions } from './transaction-actions';
import { ConfidentialText } from '@/components/vault/confidential-text';
import { RowTotal } from '@/components/vault/sealed-amounts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('bank.detail');
  return { title: t('title') };
}

export default async function BankTransactionPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  if (!UUID.test(params.id)) notFound();
  const locale = await getLocale();
  const t = await getTranslations('bank');

  let tx: BankTransactionDetail;
  try {
    tx = await apiFetch<BankTransactionDetail>(`/api/v1/bank-reconciliation/transactions/${params.id}`);
  } catch (error) {
    if (error instanceof NotSignedInError) redirect({ href: '/login', locale });
    if (error instanceof ApiError && error.status === 404) notFound();
    return (
      <Banner tone="err" title={t('loadError')} className="mt-6">
        <span className="font-mono text-xs">{String(error instanceof Error ? error.message : error)}</span>
      </Banner>
    );
  }

  const amount = Number(tx.amount);
  const suggest = tx.status === 'unmatched' && amount > 0;
  // Contacts (for the payer's e-mail) and matched rows (paid invoices already linked) only feed the suggestions.
  const [invoices, contacts, matchedRows, rules, expense] = await Promise.all([
    apiFetch<InvoiceRow[]>('/api/v1/invoices').catch(() => [] as InvoiceRow[]),
    suggest ? apiFetch<{ id: string; email: string | null }[]>('/api/v1/contacts').catch(() => []) : Promise.resolve([]),
    suggest ? apiFetch<BankTransaction[]>('/api/v1/bank-reconciliation/transactions?status=matched').catch(() => [] as BankTransaction[]) : Promise.resolve([]),
    tx.appliedRuleId ? apiFetch<{ id: string; name: string }[]>('/api/v1/bank-reconciliation/rules').catch(() => []) : Promise.resolve([]),
    tx.matchedExpenseId ? apiFetch<Expense>(`/api/v1/expenses/${tx.matchedExpenseId}`).catch(() => null) : Promise.resolve(null)
  ]);
  const rule = tx.appliedRuleId ? rules.find((r) => r.id === tx.appliedRuleId) : undefined;
  const matched = tx.matchedInvoiceId ? invoices.find((i) => i.id === tx.matchedInvoiceId) : undefined;
  const candidates = suggest
    ? rankCandidates(tx, invoices, {
        contactEmails: new Map(contacts.filter((c) => c.email).map((c) => [c.id, c.email!])),
        linkedInvoiceIds: new Set(matchedRows.map((r) => r.matchedInvoiceId).filter((id): id is string => Boolean(id)))
      }).slice(0, 8)
    : [];
  // Without a variable symbol or an amount that fits, the suggestions are only
  // guesses (same payer, an older invoice), and the payment is most likely a new sale.
  const draftFirst = suggest && !candidates.some((c) => c.reasons.includes('vs') || c.reasons.includes('amount'));

  const payment = providerPayment(tx.externalId);
  const facts: [string, ReactNode][] = [
    [t('columns.date'), formatDate(tx.transactionDate, locale)],
    [t('columns.variableSymbol'), tx.variableSymbol],
    [t('detail.account'), tx.counterpartyAccount],
    // Most lines carry no message; a "–" row for it is just noise.
    ...(tx.message ? ([[t('detail.message'), tx.message]] as [string, string][]) : []),
    // Where to find the payment for a refund or a dispute.
    ...(payment
      ? ([
          [
            t('detail.transactionId'),
            <a key="tx" href={payment.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-sm hover:text-primary">
              {payment.id}
              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
            </a>
          ]
        ] as [string, ReactNode][])
      : []),
    [t('detail.importFile'), tx.import.filename],
    [t('detail.importedAt'), formatDate(tx.import.importedAt, locale)]
  ];

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/bank" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary">
        <ArrowLeft className="h-4 w-4" />
        {t('detail.backToList')}
      </Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={cn(
              'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full',
              amount < 0 ? 'bg-destructive/10 text-destructive' : 'bg-success/10 text-success'
            )}
          >
            {amount < 0 ? <ArrowUpRight className="h-5 w-5" /> : <ArrowDownLeft className="h-5 w-5" />}
          </span>
          <div className="min-w-0">
            <h1 className="text-2xl font-extrabold tracking-tight tabular-nums">
              {amount > 0 && '+'}
              <span className="amount">{formatMoney(amount, tx.currency, locale)}</span>
            </h1>
            <p className="break-words text-sm text-muted-foreground">
              {tx.counterpartyName ?? tx.message ?? t('unknownCounterparty')}
              {tx.fee && Number(tx.fee) > 0 && <span className="ml-2">· {t('fee', { amount: formatMoney(Number(tx.fee), tx.currency, locale) })}</span>}
            </p>
          </div>
          <span className={cn('shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold', TX_STATUS_CLASSES[tx.status])}>{t(`status.${tx.status}`)}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {draftFirst && <TransactionActions id={tx.id} status={tx.status} createDraft primary />}
          <TransactionActions id={tx.id} status={tx.status} />
        </div>
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-[1fr_280px]">
        <div className="min-w-0 space-y-4">
          {tx.status === 'matched' && (
            <section className="rounded-xl border border-success/40 bg-success/5 p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-success">{t('detail.matchedTo')}</h2>
              {tx.matchedExpenseId ? (
                expense ? (
                  <Link href={`/expenses/${expense.id}`} className="mt-2 flex items-center gap-3 rounded-lg p-2 hover:bg-card">
                    <Receipt className="h-5 w-5 text-primary" />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">{expense.supplierNameRaw ?? expense.description}</div>
                      <div className="text-xs text-muted-foreground">{expense.needsReview ? t('detail.expenseNeedsReview') : expense.description}</div>
                    </div>
                    <span className="font-semibold tabular-nums"><span className="amount">{formatMoney(Number(expense.amount), expense.currency, locale)}</span></span>
                  </Link>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">{t('detail.expenseGone')}</p>
                )
              ) : matched ? (
                <Link href={`/invoices/${matched.id}`} className="mt-2 flex items-center gap-3 rounded-lg p-2 hover:bg-card">
                  <FileText className="h-5 w-5 text-primary" />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{matched.invoiceNumber ?? t('detail.draft')}</div>
                    <div className="text-xs text-muted-foreground"><ConfidentialText value={matched.contactName} compact /></div>
                  </div>
                  <span className="font-semibold tabular-nums"><RowTotal value={matched.total} cipher={matched.encAmounts} currency={matched.currency} /></span>
                </Link>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">{t('detail.invoiceGone')}</p>
              )}
            </section>
          )}

          {tx.status === 'unmatched' && amount > 0 && (
            <section className="rounded-xl border border-border bg-card p-4">
              {draftFirst && (
                <div className="mb-4 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                  <p className="font-semibold">{t('detail.noFitTitle')}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{t('detail.createDraftHint')}</p>
                </div>
              )}
              <InfoHint hint={t('detail.suggestionsHint')} label={t('detail.suggestions')}>
                <h2 className="font-bold">{t(draftFirst && candidates.length > 0 ? 'detail.weakSuggestions' : 'detail.suggestions')}</h2>
              </InfoHint>
              {candidates.length === 0 ? (
                <p className="mt-4 text-sm text-muted-foreground">{t('detail.noCandidates')}</p>
              ) : (
                <ul className="mt-3 divide-y divide-border">
                  {candidates.map(({ invoice, reasons, paid }) => (
                    <li key={invoice.id} className="flex flex-wrap items-center gap-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <Link href={`/invoices/${invoice.id}`} className="font-semibold hover:text-primary">
                          {invoice.invoiceNumber}
                        </Link>
                        <div className="truncate text-xs text-muted-foreground">
                          <ConfidentialText value={invoice.contactName} compact /> ·{' '}
                          {paid
                            ? `${t('detail.paidOn')} ${formatDate(invoice.paidAt ?? invoice.issueDate, locale) ?? '–'}`
                            : `${t('detail.due')} ${formatDate(invoice.dueDate, locale) ?? '–'}`}
                        </div>
                        {reasons.length > 0 && (
                          <div className="mt-0.5 text-xs font-semibold text-primary">{reasons.map((r) => t(`detail.reason.${r}`)).join(' · ')}</div>
                        )}
                        {paid && <div className="mt-0.5 text-xs text-muted-foreground">{t('detail.paidHint')}</div>}
                      </div>
                      <span className="font-semibold tabular-nums"><RowTotal value={invoice.total} cipher={invoice.encAmounts} currency={invoice.currency} /></span>
                      <TransactionActions id={tx.id} status={tx.status} matchInvoiceId={invoice.id} matchPaid={paid} secondary={draftFirst} />
                    </li>
                  ))}
                </ul>
              )}
              {/* No invoice at all (a new sale): a draft to review, never issued from here. With no
                  real fit the button already leads in the header. */}
              {!draftFirst && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                  <p className="min-w-0 flex-1 text-xs text-muted-foreground">{t('detail.createDraftHint')}</p>
                  <TransactionActions id={tx.id} status={tx.status} createDraft />
                </div>
              )}
            </section>
          )}

          {tx.status === 'unmatched' && amount < 0 && (
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
              <p className="min-w-0 flex-1 text-sm text-muted-foreground">{t('detail.outgoingHint')}</p>
              <TransactionActions id={tx.id} status={tx.status} createExpense />
            </section>
          )}
          {tx.status === 'ignored' && <Banner tone="info">{t('detail.ignoredHint')}</Banner>}
          {rule && (
            <Link href="/bank/rules" className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-3 text-sm hover:border-primary/50">
              <ListFilter className="h-4 w-4 shrink-0 text-primary" />
              <span className="min-w-0">{t('detail.ruleApplied', { rule: rule.name })}</span>
            </Link>
          )}
        </div>

        <aside className="rounded-xl border border-border bg-card p-4 text-sm">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('detail.facts')}</h2>
          <dl className="mt-3 space-y-2.5">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="font-semibold [overflow-wrap:anywhere]">{value ?? '–'}</dd>
              </div>
            ))}
          </dl>
        </aside>
      </div>
    </div>
  );
}
