import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { publicPageMetadata } from '@/lib/seo';
import { GuestInvoiceList } from './guest-invoice-list';

/**
 * The invoices a visitor downloaded on /create-invoice without an account,
 * as their browser kept them. A tool, not a document: every visitor sees
 * their own list and a crawler sees only the empty state, so it is
 * `noindex,follow` (the links to the generator and sign-up still count) and
 * left out of the sitemap and of llms.txt. Not disallowed in robots.txt
 * either: a crawler has to fetch the page to read the noindex.
 */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'guestHistory' });
  return {
    ...publicPageMetadata({ locale, path: '/create-invoice/my-invoices', title: t('title'), description: t('description') }),
    robots: { index: false, follow: true }
  };
}

export default async function GuestHistoryPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('guestHistory');
  return (
    <section className="container max-w-3xl py-10 sm:py-14">
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t('title')}</h1>
      <p className="mt-3 text-base text-muted-foreground">{t('lead')}</p>
      {/* Customers, amounts and addresses: never recorded by Clarity (see create-invoice/page.tsx). */}
      <div data-clarity-mask="true">
        <GuestInvoiceList />
      </div>
    </section>
  );
}
