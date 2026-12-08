import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { NOINDEX } from '@/lib/seo';
import { PaddleCheckout } from '../paddle-checkout';

export const metadata: Metadata = { robots: NOINDEX };
export const dynamic = 'force-dynamic';

/**
 * Paddle's checkout for a one-off pack (`AddonsService.packCheckout` with
 * BILLING_PROVIDER=paddle). Same page as `/pay`, but the buyer lands back in
 * the add-ons section. The pack is credited by the webhook, not from here.
 */
export default async function PayPackPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations('paddleCheckout');
  const tApp = await getTranslations('app');
  const token = process.env.PADDLE_CLIENT_TOKEN?.trim() || null;
  const sandbox = process.env.PADDLE_ENV?.trim().toLowerCase() === 'sandbox';

  return (
    <div className="mx-auto max-w-lg px-4 py-12 sm:py-16">
      <p className="mb-8 text-center text-sm font-medium text-muted-foreground">{tApp('name')}</p>
      <div className="rounded-lg border border-border bg-card p-6 sm:p-8">
        <h1 className="text-xl font-semibold tracking-tight">{t('title')}</h1>
        <PaddleCheckout token={token} sandbox={sandbox} locale={locale} kind="pack" />
        <p className="mt-6 text-xs text-muted-foreground">{t('merchantNote')}</p>
      </div>
    </div>
  );
}