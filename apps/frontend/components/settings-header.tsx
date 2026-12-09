import { ArrowLeft } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

/**
 * Back-to-settings link, page title and one-line description of a settings
 * sub-page. `back` points the link elsewhere for a page that moved under
 * another section (platform payouts live under /bank).
 */
export async function SettingsHeader({
  title,
  description,
  action,
  back
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  back?: { href: string; label: string };
}) {
  const t = await getTranslations('settings');
  return (
    <div>
      <Link href={back?.href ?? "/settings"} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary">
        <ArrowLeft className="h-4 w-4" />
        {back?.label ?? t('backToSettings')}
      </Link>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
        {action}
      </div>
    </div>
  );
}
