import type { Metadata } from 'next';
import { BookOpen, Coins, Gift, ShieldCheck, Ticket, Webhook } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PartnerChecklist, PartnerSegmentPage } from '@/components/partner-segment';
import { publicPageMetadata } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'partnerSegments.sellers' });
  return publicPageMetadata({ locale, path: '/for-sellers', title: t('seoTitle'), description: t('lead') });
}

/**
 * For e-shop platforms, marketplaces, payment gateways and e-commerce
 * agencies. There is no ready-made shop plugin, so the page offers the code
 * and the existing REST API and says plainly that orders are not invoiced
 * automatically.
 */
export default async function ForSellersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('partnerSegments.sellers');
  return (
    <PartnerSegmentPage
      locale={locale}
      segment="sellers"
      offers={[
        { key: 'code', icon: Ticket },
        { key: 'benefit', icon: Gift },
        { key: 'credit', icon: Coins },
        { key: 'api', icon: Webhook },
        { key: 'guide', icon: BookOpen },
        { key: 'private', icon: ShieldCheck }
      ]}
    >
      <PartnerChecklist className="mt-12" title={t('customers.title')} lead={t('customers.lead')} points={t.raw('customers.points') as string[]}>
        <p className="mt-4 text-xs text-muted-foreground">{t('customers.note')}</p>
      </PartnerChecklist>
    </PartnerSegmentPage>
  );
}
