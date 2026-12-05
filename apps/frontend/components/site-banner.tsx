'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Banner } from '@/components/banner';
import { Link } from '@/i18n/navigation';
import { intlLocale } from '@/i18n/locales';
import { BANNER_TONE, bannerKey, type ActiveSiteBanner } from '@/lib/site-banner';

const DISMISSED = 'billanta.siteBanner.dismissed';

function readDismissed(): string | null {
  try {
    return window.sessionStorage.getItem(DISMISSED);
  } catch {
    return null;
  }
}

/**
 * Staff's site-wide notice (maintenance, an incident, a new feature), set
 * at /admin/site-banner. Fetched in the browser so the marketing pages stay
 * static. Closing it hides it for the rest of the browser session, until
 * staff change the text or the expiry.
 */
export function SiteBanner({ className }: { className?: string }) {
  const [banner, setBanner] = useState<ActiveSiteBanner | null>(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/public/site-banner')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { banner: ActiveSiteBanner | null } | null) => {
        const b = d?.banner ?? null;
        if (!alive || !b) return;
        // The proxy caches for a minute; an expiry in that window still hides it.
        if (b.expiresAt && Date.parse(b.expiresAt) <= Date.now()) return;
        if (readDismissed() === bannerKey(b)) return;
        setBanner(b);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  if (!banner) return null;

  const dismiss = () => {
    try {
      window.sessionStorage.setItem(DISMISSED, bannerKey(banner));
    } catch {
      // Private mode without storage: it just comes back on the next page.
    }
    setBanner(null);
  };

  return <SiteBannerView banner={banner} onDismiss={dismiss} className={className} />;
}

/** The banner itself, shared with the admin preview so staff see exactly what visitors get. */
export function SiteBannerView({
  banner,
  onDismiss,
  className
}: {
  banner: Pick<ActiveSiteBanner, 'preset' | 'params' | 'customText' | 'severity'>;
  onDismiss?: () => void;
  className?: string;
}) {
  const t = useTranslations('siteBanner');
  const locale = useLocale();
  const time = banner.params.at
    ? new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(banner.params.at))
    : '';
  const link = (chunks: React.ReactNode) => <Link href="/changelog">{chunks}</Link>;
  const preset =
    banner.preset === 'maintenance'
      ? time
        ? t('maintenance', { time })
        : t('maintenanceNoTime')
      : banner.preset === 'incident'
        ? t('incident')
        : banner.preset === 'new_feature'
          ? t.rich('newFeature', { link })
          : null;

  return (
    <Banner
      tone={BANNER_TONE[banner.severity] ?? 'info'}
      title={preset ?? undefined}
      className={className}
      action={
        onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={t('dismiss')}
            title={t('dismiss')}
            className="-m-1 rounded-md p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )
      }
    >
      {banner.customText}
    </Banner>
  );
}
