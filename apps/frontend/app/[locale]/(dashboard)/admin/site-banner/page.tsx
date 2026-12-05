import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SiteBannerForm } from '@/components/admin-site-banner';
import { InfoHint } from '@/components/info-hint';
import { platformAdminFetch } from '@/lib/platform-admin';
import { NOINDEX } from '@/lib/seo';
import type { ActiveSiteBanner, SiteBannerRow } from '@/lib/site-banner';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('adminSiteBanner');
  return { title: t('title'), robots: NOINDEX };
}

/** Billanta staff: the one notice shown across the marketing site and the dashboard. */
export default async function AdminSiteBannerPage() {
  const t = await getTranslations('adminSiteBanner');
  const { row, active } = await platformAdminFetch<{ row: SiteBannerRow; active: ActiveSiteBanner | null }>('/site-banner');
  return (
    <div className="mx-auto max-w-3xl">
      <InfoHint hint={t('description')}>
        <h1 className="text-2xl font-extrabold tracking-tight">{t('title')}</h1>
      </InfoHint>
      <div className="mt-6">
        <SiteBannerForm row={row} live={active !== null} />
      </div>
    </div>
  );
}
