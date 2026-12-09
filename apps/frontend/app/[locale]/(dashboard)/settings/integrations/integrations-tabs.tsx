'use client';

import { Bot, KeyRound, Plug, Webhook } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

const TABS = [
  { key: 'apps', href: '/settings/integrations', icon: Plug },
  { key: 'assistant', href: '/settings/integrations/assistant', icon: Bot },
  { key: 'apiKeys', href: '/settings/integrations/api-keys', icon: KeyRound },
  { key: 'webhooks', href: '/settings/integrations/webhooks', icon: Webhook }
] as const;

/** Aplikace / AI asistent / API klíče / Webhooky. Scrolls sideways on a phone instead of wrapping. */
export function IntegrationsTabs() {
  const t = useTranslations('settings.integrationsHub.tabs');
  const pathname = usePathname();
  return (
    <nav aria-label={t('label')} className="mt-5 -mx-4 overflow-x-auto border-b border-border px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-1">
        {TABS.map(({ key, href, icon: Icon }) => {
          const active = pathname === href;
          return (
            <li key={key}>
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  '-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-semibold transition-colors',
                  active ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {t(key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
