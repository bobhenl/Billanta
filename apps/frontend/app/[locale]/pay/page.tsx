import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { NOINDEX } from '@/lib/seo';
import { PaddleCheckout } from './paddle-checkout';

export const metadata: Metadata = { robots: NOINDEX };
export const dynamic = 'force-dynamic';

/**
 * Paddle's checkout page (BILLING_PROVIDER=paddle, docs/billing/paddle.md).
 * The backend creates a Paddle transaction and sends the buyer here with
 * `?_ptxn=txn_…`; Paddle.js opens its overlay for it.
 *
 * It lives outside the dashboard on purpose: the app's sections send
 * `connect-src 'self'` (next.config.mjs), and Paddle.js talks to Paddle's
 * hosts from the page. This page shows no company data, so it keeps the
 * plain site policy and the app's stays as strict as it was. It needs no
 * session either: the transaction id is all Paddle.js needs.
 */
export default async function PayPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations('paddleCheckout');
  const tApp = await getTranslations('app');
  // The client-side token is public by design (it can only open checkouts); read at request time.
  const token = process.env.PADDLE_CLIENT_TOKEN?.trim() || null;
  const sandbox = process.env.PADDLE_ENV?.trim().toLowerCase() === 'sandbox';

  return (
    <div className="mx-auto max-w-lg px-4 py-12 sm:py-16">
      <p className="mb-8 text-center text-sm font-medium text-muted-foreground">{tApp('name')}</p>
      <div className="rounded-lg border border-border bg-card p-6 sm:p-8">
        <h1 className="text-xl font-semibold tracking-tight">{t('title')}</h1>
        <PaddleCheckout token={token} sandbox={sandbox} locale={locale} />
        <p className="mt-6 text-xs text-muted-foreground">{t('merchantNote')}</p>
      </div>
    </div>
  );
}
