import type { Metadata } from 'next';
import { ArrowLeft, Download, ExternalLink } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { FaqList, faqEntries, faqLd } from '@/components/segment-page';
import { Link } from '@/i18n/navigation';
import { type Field, groupOperations, inlineParts, isOpenApiDoc, type OpenApiDoc, type Operation, textBlocks, fieldsOf } from '@/lib/openapi-reference';
import { FEATURE_MIN_PLAN } from '@/lib/plans';
import { publicApiBase } from '@/lib/public-api';
import { jsonLd, publicPageMetadata } from '@/lib/seo';
import { buttonClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';

const PATH = '/developers/api';
const SPEC_PATH = '/api/v1/openapi.json';
const BACKEND_URL = (process.env.BACKEND_URL ?? 'http://localhost:3000').replace(/\/$/, '');

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'developersApi' });
  return publicPageMetadata({ locale, path: PATH, title: t('seoTitle'), description: t('lead') });
}

/** The backend's public spec. Fails soft: the page still renders its links without it. */
async function loadSpec(): Promise<OpenApiDoc | null> {
  try {
    const res = await fetch(`${BACKEND_URL}${SPEC_PATH}`, { next: { revalidate: 3600 }, signal: AbortSignal.timeout(3000) });
    if (!res.ok) return null;
    const body: unknown = await res.json();
    return isOpenApiDoc(body) ? body : null;
  } catch {
    return null;
  }
}

function Inline({ text }: { text: string }) {
  return (
    <>
      {inlineParts(text).map((part, i) =>
        part.code ? (
          <code key={i} className="break-words rounded bg-muted px-1 py-0.5 font-mono text-[0.8em] text-foreground">
            {part.text}
          </code>
        ) : (
          <span key={i}>{part.text}</span>
        )
      )}
    </>
  );
}

function Prose({ text }: { text: string }) {
  const blocks = textBlocks(text);
  return (
    <div className="space-y-2">
      {blocks.map((b, i) =>
        b.kind === 'heading' ? (
          <h3 key={i} className="pt-3 text-base font-bold text-foreground">
            {b.text}
          </h3>
        ) : b.kind === 'item' ? (
          <p key={i} className="pl-4 -indent-3">
            • <Inline text={b.text} />
          </p>
        ) : (
          <p key={i}>
            <Inline text={b.text} />
          </p>
        )
      )}
    </div>
  );
}

const METHOD_CLASS: Record<string, string> = {
  get: 'bg-muted text-foreground',
  post: 'bg-primary/10 text-primary',
  put: 'bg-primary/10 text-primary',
  patch: 'bg-primary/10 text-primary',
  delete: 'bg-destructive/10 text-destructive'
};

function Method({ method }: { method: string }) {
  return <span className={cn('inline-block w-14 shrink-0 rounded px-1.5 py-0.5 text-center font-mono text-[11px] font-bold uppercase', METHOD_CLASS[method])}>{method}</span>;
}

function Code({ children }: { children: string }) {
  return <pre className="overflow-x-auto rounded-lg border border-border bg-muted/50 p-3 font-mono text-xs leading-relaxed">{children}</pre>;
}

function Fields({ fields, labels }: { fields: Field[]; labels: { required: string; optional: string } }) {
  return (
    <ul className="divide-y divide-border rounded-lg border border-border">
      {fields.map((f) => (
        <li key={f.name} className="min-w-0 px-3 py-2">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <code className="break-all font-mono text-xs font-bold text-foreground">{f.name}</code>
            <span className="break-words font-mono text-[11px] text-muted-foreground">{f.type}</span>
            <span className={cn('text-[11px] font-semibold', f.required ? 'text-primary' : 'text-muted-foreground')}>{f.required ? labels.required : labels.optional}</span>
          </div>
          {f.description && <p className="mt-0.5 text-xs">{f.description}</p>}
          {f.notes.length > 0 && <p className="mt-0.5 break-words text-[11px] text-muted-foreground">{f.notes.join(' · ')}</p>}
          {f.children.length > 0 && (
            <details className="mt-1.5">
              <summary className="cursor-pointer text-xs font-semibold text-primary">{f.name} ›</summary>
              <div className="mt-1.5">
                <Fields fields={f.children} labels={labels} />
              </div>
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}

type Labels = (key: 'required' | 'optional' | 'scope' | 'parameters' | 'body' | 'bodyFree' | 'responses' | 'example') => string;

function OperationCard({ op, t }: { op: Operation; t: Labels }) {
  const fieldLabels = { required: t('required'), optional: t('optional') };
  return (
    <section id={op.anchor} className="scroll-mt-20 rounded-xl border border-border bg-card p-4 sm:p-5">
      <h3 className="flex min-w-0 items-start gap-2">
        <Method method={op.method} />
        <code className="min-w-0 break-all font-mono text-sm font-bold">{op.path}</code>
      </h3>
      {op.summary && <p className="mt-2 font-semibold">{op.summary}</p>}
      <div className="mt-2 space-y-3 text-sm text-muted-foreground">
        {op.description && <Prose text={op.description} />}
        <p>
          <span className="font-semibold text-foreground">{t('scope')}:</span> <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">{op.scope}</code>
        </p>
        {op.parameters.length > 0 && (
          <div>
            <h4 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-foreground">{t('parameters')}</h4>
            <Fields
              fields={op.parameters.map((p) => ({ name: p.name, type: `${p.type} · ${p.in}`, required: p.required, description: p.description, notes: [], children: [] }))}
              labels={fieldLabels}
            />
          </div>
        )}
        {op.bodyType && (
          <div>
            <h4 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-foreground">
              {t('body')} <span className="font-mono font-normal normal-case text-muted-foreground">{op.bodyType}</span>
            </h4>
            {op.body.length > 0 ? <Fields fields={op.body} labels={fieldLabels} /> : <p className="text-xs">{t('bodyFree')}</p>}
          </div>
        )}
        <div>
          <h4 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-foreground">{t('responses')}</h4>
          <ul className="space-y-1 text-xs">
            {op.responses.map((r) => (
              <li key={r.status}>
                <code className="font-mono font-bold text-foreground">{r.status}</code> {r.description}
              </li>
            ))}
          </ul>
        </div>
        <details>
          <summary className="cursor-pointer text-xs font-bold uppercase tracking-wide text-primary">{t('example')}</summary>
          <div className="mt-2">
            <Code>{op.curl}</Code>
          </div>
        </details>
      </div>
    </section>
  );
}

/**
 * The API reference, drawn from the backend's public OpenAPI document so it
 * lists exactly what a key can call (apps/backend/src/openapi). The texts
 * that come from the spec are English, like the API; the page around them
 * is translated. The only JSON-LD is the FAQ at the end, shown even when the
 * spec does not load: the only breadcrumb would be two rungs.
 */
export default async function ApiReferencePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('developersApi');
  const tFaq = await getTranslations('pageFaq');
  const tPlan = await getTranslations('billing.planNames');
  const api = publicApiBase();
  const faq = faqEntries(tFaq, 'developersApi', { url: `${api}${SPEC_PATH}`, plan: tPlan(FEATURE_MIN_PLAN.api_keys) });
  const spec = await loadSpec();
  const groups = spec ? groupOperations(spec, api) : [];
  const webhook = spec ? fieldsOf(spec, spec.components?.schemas?.WebhookEvent) : [];
  const navList = (
    <ul className="space-y-3 text-sm">
      <li>
        <a href="#overview" className="font-semibold hover:text-primary">
          {t('overview')}
        </a>
      </li>
      {groups.map((g) => (
        <li key={g.name}>
          <a href={`#tag-${g.name}`} className="font-semibold hover:text-primary">
            {g.name}
          </a>
          <ul className="mt-1 space-y-1">
            {g.operations.map((op) => (
              <li key={op.anchor}>
                <a href={`#${op.anchor}`} className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground hover:text-primary">
                  <Method method={op.method} />
                  <span className="min-w-0 truncate font-mono">{op.path.replace('/api/v1', '')}</span>
                </a>
              </li>
            ))}
          </ul>
        </li>
      ))}
      {webhook.length > 0 && (
        <li>
          <a href="#webhooks" className="font-semibold hover:text-primary">
            {t('webhooks')}
          </a>
        </li>
      )}
    </ul>
  );

  return (
    <article className="container max-w-6xl py-10 sm:py-14">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(faqLd(faq))} />
      <Link href="/developers" className="inline-flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-primary">
        <ArrowLeft className="h-4 w-4" />
        {t('back')}
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">{t('title')}</h1>
      <p className="mt-3 max-w-3xl text-lg text-muted-foreground">{t('lead')}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <a href={`${api}${SPEC_PATH}`} className={buttonClass.primary} download="billanta-openapi.json">
          <Download className="h-4 w-4" />
          {t('download')}
        </a>
        <a href={`${api}/api/docs`} target="_blank" rel="noreferrer" className={buttonClass.secondary}>
          <ExternalLink className="h-4 w-4" />
          {t('console')}
        </a>
      </div>
      <p className="mt-3 break-words text-xs text-muted-foreground">
        {t('specUrl')} <code className="break-all font-mono">{`${api}${SPEC_PATH}`}</code>
        {locale !== 'en' && <> · {t('english')}</>}
      </p>

      {!spec ? (
        <p className="mt-10 rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">{t('unavailable')}</p>
      ) : (
        <div className="mt-10 grid gap-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
          <nav aria-label={t('endpoints')} className="min-w-0 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto">
            {/* Folded on a phone so the endpoints start on the first screen; always open beside them on a wide one. */}
            <details className="rounded-xl border border-border bg-card p-3 lg:hidden">
              <summary className="cursor-pointer text-sm font-bold">{t('endpoints')}</summary>
              <div className="mt-2">{navList}</div>
            </details>
            <div className="hidden lg:block">{navList}</div>
          </nav>

          <div className="min-w-0 space-y-12">
            <section id="overview" className="scroll-mt-20">
              <h2 className="text-xl font-extrabold tracking-tight">{t('overview')}</h2>
              <div className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground">
                <Prose text={spec.info.description ?? ''} />
              </div>
            </section>

            {groups.map((g) => (
              <section key={g.name} id={`tag-${g.name}`} className="scroll-mt-20">
                <h2 className="text-xl font-extrabold tracking-tight">{g.name}</h2>
                {g.description && <p className="mt-1 text-sm text-muted-foreground">{g.description}</p>}
                <div className="mt-4 space-y-4">
                  {g.operations.map((op) => (
                    <OperationCard key={op.anchor} op={op} t={t} />
                  ))}
                </div>
              </section>
            ))}

            {webhook.length > 0 && (
              <section id="webhooks" className="scroll-mt-20">
                <h2 className="text-xl font-extrabold tracking-tight">{t('webhooks')}</h2>
                <div className="mt-3 space-y-3 text-sm text-muted-foreground">
                  <Prose text={spec.components?.schemas?.WebhookEvent?.description ?? ''} />
                  <Fields fields={webhook} labels={{ required: t('required'), optional: t('optional') }} />
                </div>
              </section>
            )}
          </div>
        </div>
      )}

      <div className="max-w-3xl">
        <FaqList title={tFaq('title')} faq={faq} />
      </div>
    </article>
  );
}
