import type { Metadata } from 'next';
import { BookOpen, Coins, Gift, ListChecks, ShieldCheck, Ticket } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PartnerChecklist, PartnerSegmentPage } from '@/components/partner-segment';
import { publicPageMetadata } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'partnerSegments.hosting' });
  return publicPageMetadata({ locale, path: '/for-hosting', title: t('seoTitle'), description: t('lead') });
}

/**
 * For game server, web and VPS hosts. Their customers sell ranks through
 * Tebex, run shops or invoice clients, so a host can hand out one code in
 * its client area without building any integration.
 */
export default async function ForHostingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('partnerSegments.hosting');
  return (
    <PartnerSegmentPage
      locale={locale}
      segment="hosting"
      offers={[
        { key: 'code', icon: Ticket },
        { key: 'benefit', icon: Gift },
        { key: 'credit', icon: Coins },
        { key: 'guide', icon: BookOpen },
        { key: 'listing', icon: ListChecks },
        { key: 'private', icon: ShieldCheck }
      ]}
    >
      <PartnerChecklist className="mt-12" title={t('customers.title')} lead={t('customers.lead')} points={t.raw('customers.points') as string[]}>
        <p className="mt-4 text-xs text-muted-foreground">{t('customers.note')}</p>
      </PartnerChecklist>
    </PartnerSegmentPage>
  );
}
