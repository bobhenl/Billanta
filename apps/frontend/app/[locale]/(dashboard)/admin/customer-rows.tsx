'use client';

import { Fragment, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

export type CustomerStatus = 'paying' | 'past_due' | 'trial' | 'free';

/** One customer, already formatted by the server page; nothing here reaches the backend. */
export interface CustomerRowView {
  n: number;
  companyName: string;
  country: string;
  planName: string;
  status: CustomerStatus;
  dormant: boolean;
  created: string;
  trialEnds: string;
  lastLogin: string;
  lastActivity: string;
  users: string;
  invoices: string;
  ownerEmail: string;
  ownerVerified: boolean;
  source: string;
  ownerLastLogin: string;
  ownerLastActivity: string;
  ageDays: number;
  trialLeftDays: number | null;
  invoicesPerUser: string;
}

export const STATUS_TONE: Record<CustomerStatus, string> = {
  paying: 'bg-success/15 text-success',
  past_due: 'bg-destructive/15 text-destructive',
  trial: 'bg-primary/10 text-primary',
  free: 'bg-secondary text-muted-foreground'
};

const COLUMNS = 10;

/**
 * The customer rows; a click opens the company's details under its row.
 * The details show only what the list already carries: the insights
 * functions return no company id, so there is nothing to load a separate
 * page by, and that is deliberate (migration 0147).
 */
export function CustomerRows({ rows }: { rows: CustomerRowView[] }) {
  const t = useTranslations('adminInsights');
  const [open, setOpen] = useState<number | null>(null);

  return (
    <tbody>
      {rows.map((c) => {
        const isOpen = open === c.n;
        const toggle = () => setOpen(isOpen ? null : c.n);
        return (
          <Fragment key={c.n}>
            <tr onClick={toggle} className={cn('cursor-pointer border-t border-border align-top hover:bg-secondary/40', isOpen && 'bg-secondary/40')}>
              <td className="px-3 py-2 text-muted-foreground tabular-nums">{c.n}</td>
              <td className="px-3 py-2">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-label={t('detail.show')}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle();
                  }}
                  className="flex items-start gap-1 text-left"
                >
                  <ChevronDown className={cn('mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform', isOpen && 'rotate-180')} aria-hidden />
                  <span>
                    <span className="font-semibold">{c.companyName}</span>
                    <span className="block text-xs text-muted-foreground">{c.country}</span>
                  </span>
                </button>
              </td>
              <td className="px-3 py-2">
                <span className="font-semibold">{c.planName}</span>
                <span className="mt-1 flex flex-wrap gap-1">
                  <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', STATUS_TONE[c.status])}>{t(`status.${c.status}`)}</span>
                  {c.dormant && (
                    <span title={t('customers.dormantHint')} className="rounded-full bg-warning/15 px-2 py-0.5 text-xs font-semibold text-warning">
                      {t('customers.dormant')}
                    </span>
                  )}
                </span>
              </td>
              <td className="whitespace-nowrap px-3 py-2">{c.created}</td>
              <td className="whitespace-nowrap px-3 py-2">{c.trialEnds}</td>
              <td className="whitespace-nowrap px-3 py-2">{c.lastLogin}</td>
              <td className="whitespace-nowrap px-3 py-2">{c.lastActivity}</td>
              <td className="px-3 py-2 text-right tabular-nums">{c.users}</td>
              <td className="px-3 py-2 text-right tabular-nums">{c.invoices}</td>
              <td className="px-3 py-2">
                <span className="font-mono text-sm">{c.ownerEmail}</span>
              </td>
            </tr>
            {isOpen && (
              <tr className="bg-secondary/20">
                <td colSpan={COLUMNS} className="px-3 pb-4 pt-1">
                  <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
                    <Item label={t('detail.ageLabel')} value={t('detail.days', { n: c.ageDays })} />
                    {c.trialLeftDays !== null && <Item label={t('detail.trialLeftLabel')} value={t('detail.days', { n: c.trialLeftDays })} />}
                    <Item label={t('detail.invoicesPerUser')} value={c.invoicesPerUser} />
                    <Item
                      label={t('customers.owner')}
                      value={
                        <>
                          <span className="font-mono">{c.ownerEmail}</span>{' '}
                          <span className={cn('rounded-full px-1.5 py-0.5 text-xs font-semibold', c.ownerVerified ? 'bg-success/15 text-success' : 'bg-secondary text-muted-foreground')}>
                            {c.ownerVerified ? t('customers.verified') : t('customers.unverified')}
                          </span>
                        </>
                      }
                    />
                    <Item label={t('customers.source')} value={c.source} />
                    <Item label={`${t('customers.owner')}: ${t('customers.ownerLastLogin')}`} value={c.ownerLastLogin} />
                    <Item label={`${t('customers.owner')}: ${t('customers.ownerLastActivity')}`} value={c.ownerLastActivity} />
                  </dl>
                  <p className="mt-3 text-xs text-muted-foreground">{t('detail.notLoaded')}</p>
                </td>
              </tr>
            )}
          </Fragment>
        );
      })}
    </tbody>
  );
}

function Item({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5">{value}</dd>
    </div>
  );
}
