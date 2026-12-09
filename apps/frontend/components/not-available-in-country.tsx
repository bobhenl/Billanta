import { getLocale, getTranslations } from 'next-intl/server';
import { Banner } from '@/components/banner';
import { SettingsHeader } from '@/components/settings-header';

/**
 * A settings page opened by URL (bookmark, old link, search) from a company
 * whose country has no such feature: the hub hides the row, this says why
 * instead of showing a form that would only fail.
 */
export async function NotAvailableInCountry({ title, country }: { title: string; country: string }) {
  const t = await getTranslations('settings');
  const locale = await getLocale();
  const name = new Intl.DisplayNames([locale], { type: 'region' }).of(country) ?? country;
  return (
    <div className="mx-auto max-w-3xl">
      <SettingsHeader title={title} />
      <Banner tone="info" className="mt-6">
        {t('notAvailableIn', { country: name })}
      </Banner>
    </div>
  );
}
