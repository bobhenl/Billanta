'use client';

import { ArrowRight, MapPin } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useAbroadCountry, useCountryResources } from '@/components/country-resources';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

/**
 * The lessons and the classroom practice companies follow Czech and Slovak
 * law. A teacher from elsewhere (components/country-resources.tsx decides who
 * is) gets told so, and pointed at what works for their class: the demo with
 * a company from their country, the rules of their country, and each
 * lesson's "same exercise for another country". Nothing in the server HTML.
 */
export function SchoolsAbroadNote({ lessonsLink = false, className }: { lessonsLink?: boolean; className?: string }) {
  const t = useTranslations('schools.abroad');
  const abroad = useAbroadCountry();
  const rules = useCountryResources()?.links[0];
  if (!abroad) return null;
  return (
    <div role="note" className={cn('mt-6 max-w-3xl rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm leading-relaxed sm:p-5', className)}>
      <h2 className="flex items-center gap-2 font-bold">
        <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        {t('title')}
      </h2>
      <p className="mt-2">{t('body')}</p>
      <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 font-semibold text-primary">
        <li>
          <Link href={{ pathname: '/demo', query: { country: abroad } }} className="inline-flex items-center gap-1 hover:underline">
            {t('demo')}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </li>
        {rules && (
          <li>
            <Link href={rules.href} className="inline-flex items-center gap-1 hover:underline">
              {rules.label}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </li>
        )}
        {lessonsLink && (
          <li>
            <Link href="/for-schools/lessons" className="inline-flex items-center gap-1 hover:underline">
              {t('lessons')}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </li>
        )}
      </ul>
    </div>
  );
}

/** Under a lesson's lead: the lesson stays on its law, with the way out for a class abroad. */
export function LessonAbroadNote({ quizAnchor, className }: { quizAnchor: string | null; className?: string }) {
  const t = useTranslations('schoolLessons.abroadNote');
  const abroad = useAbroadCountry();
  const rules = useCountryResources()?.links[0];
  if (!abroad) return null;
  const link = 'inline-flex items-center gap-1 font-medium text-primary hover:underline';
  return (
    <div role="note" className={cn('flex max-w-2xl gap-2.5 rounded-xl border border-primary/30 bg-primary/5 p-3.5 text-sm leading-relaxed print:hidden', className)}>
      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      <div className="min-w-0">
        {t('body')}
        <ul className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1">
          {rules && (
            <li>
              <Link href={rules.href} className={link}>
                {rules.label}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </li>
          )}
          <li>
            <Link href={{ pathname: '/demo', query: { country: abroad } }} className={link}>
              {t('demo')}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </li>
          {quizAnchor && (
            <li>
              <a href={`#${quizAnchor}`} className={link}>
                {t('quiz')}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}
