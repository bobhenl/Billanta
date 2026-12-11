import type { ComponentType, ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { CONTACT_EMAIL } from '@/lib/site';
import { cn } from '@/lib/utils';

type Icon = ComponentType<{ className?: string }>;

/**
 * Building blocks shared by the segment pages (/for-schools, /for-creators,
 * /events), which are otherwise plain copy: a grid of icon cards and an FAQ
 * whose entries the page also emits as FAQPage data.
 */
export function IconCards({ items }: { items: { icon: Icon; title: ReactNode; body: ReactNode }[] }) {
  return (
    <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map(({ icon: Icon, title, body }, i) => (
        <div key={i} className="rounded-xl border border-border bg-card p-5">
          <h3 className="flex items-center gap-2 font-bold">
            <Icon className="h-4 w-4 shrink-0 text-primary" />
            {title}
          </h3>
          <p className="mt-1.5 text-sm text-muted-foreground">{body}</p>
        </div>
      ))}
    </div>
  );
}

export function FaqList({ title, faq }: { title: string; faq: { q: string; a: ReactNode }[] }) {
  return (
    <>
      <h2 className="mt-12 text-xl font-bold tracking-tight">{title}</h2>
      <FaqAccordion faq={faq} className="mt-4" />
    </>
  );
}

/** The one FAQ accordion of the public site (home, pricing, segment pages), so every FAQ opens and closes the same way. */
export function FaqAccordion({ faq, className }: { faq: { q: string; a: ReactNode }[]; className?: string }) {
  return (
    <div className={cn('divide-y divide-border overflow-hidden rounded-xl border border-border bg-card', className)}>
      {faq.map(({ q, a }) => (
        <details key={q} className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-3.5 text-sm font-semibold [&::-webkit-details-marker]:hidden">
            <h3>{q}</h3>
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground transition-transform group-open:rotate-45">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </summary>
          <p className="px-4 pb-4 text-sm leading-relaxed text-muted-foreground">{a}</p>
        </details>
      ))}
    </div>
  );
}

type Translate = { (key: string, values?: Record<string, string | number>): string; raw(key: string): unknown };

/**
 * The `{ q, a }` list at `key`, each text run through ICU with `values`, so
 * prices and plan limits come from the code and the page and its FAQPage
 * data read the same strings.
 */
export function faqEntries(t: Translate, key: string, values?: Record<string, string | number>): { q: string; a: string }[] {
  return (t.raw(key) as unknown[]).map((_, i) => ({ q: t(`${key}.${i}.q`, values), a: t(`${key}.${i}.a`, values) }));
}

export function faqLd(faq: { q: string; a: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faq.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } }))
  };
}

/** A mailto with the subject filled in, or null when no contact address is configured. */
export function contactMailto(subject: string): string | null {
  return CONTACT_EMAIL ? `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}` : null;
}
