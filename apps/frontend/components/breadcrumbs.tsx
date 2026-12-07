import { Link } from '@/i18n/navigation';
import { breadcrumbLd, jsonLd } from '@/lib/seo';

/**
 * Fewest rungs worth drawing. A result shows the path *to* a page, so
 * `Home > Page` adds nothing the URL line does not already print; below
 * this neither the row nor the markup is emitted.
 */
export const MIN_BREADCRUMB_RUNGS = 3;

/**
 * A visible breadcrumb and its BreadcrumbList, built from one list so they
 * always have the same rungs, order and labels. `crumbs` are [label,
 * locale-less path], home first, the current page last (drawn as text, and
 * without `item` in the markup). The rung count is checked here, once, for
 * both: a page type that bottoms out at two rungs gets neither.
 */
export function Breadcrumbs({ locale, crumbs, label, className }: { locale: string; crumbs: [string, string][]; label: string; className?: string }) {
  // One gate for the row and the JSON-LD (see MIN_BREADCRUMB_RUNGS).
  if (crumbs.length < MIN_BREADCRUMB_RUNGS) return null;
  const last = crumbs.length - 1;
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(breadcrumbLd(locale, crumbs))} />
      <nav aria-label={label} className={className ?? 'text-sm text-muted-foreground'}>
        <ol className="flex flex-wrap items-center gap-1.5">
          {crumbs.map(([name, path], i) => (
            <li key={path} className={i === last ? 'min-w-0 truncate text-foreground' : 'flex items-center gap-1.5'} aria-current={i === last ? 'page' : undefined}>
              {i === last ? (
                name
              ) : (
                <>
                  <Link href={path} className="hover:text-foreground">
                    {name}
                  </Link>
                  <span aria-hidden="true">/</span>
                </>
              )}
            </li>
          ))}
        </ol>
      </nav>
    </>
  );
}
