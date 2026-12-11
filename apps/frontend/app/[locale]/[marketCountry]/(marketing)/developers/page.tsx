import type { Metadata } from 'next';
import { BookOpen, Download, ExternalLink } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { intlLocale } from '@/i18n/locales';
import { FaqList, faqEntries, faqLd } from '@/components/segment-page';
import { Link } from '@/i18n/navigation';
import { NOTIFICATION_EVENTS } from '@/lib/notifications';
import { defaultCurrency, FEATURE_MIN_PLAN, PACKS, PLAN_LIMITS, PLANS } from '@/lib/plans';
import { publicApiBase } from '@/lib/public-api';
import { jsonLd, publicPageMetadata } from '@/lib/seo';
import { SITE_URL } from '@/lib/site';
import { buttonClass } from '@/lib/ui-classes';

const PATH = '/developers';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'developers' });
  return publicPageMetadata({ locale, path: PATH, title: t('seoTitle'), description: t('lead') });
}

const SPEC_PATH = '/api/v1/openapi.json';
const ERROR_CODES = ['unauthorized', 'readOnly', 'notViaKey', 'quota', 'validation'] as const;
const KEY_LIMITS = ['issue', 'delete', 'contacts'] as const;

const DRAFT_REASONS = ['issue_not_requested', 'scope_missing', 'order_issuing_off', 'issuer_missing', 'daily_limit_reached', 'amount_over_limit', 'rate_unavailable', 'issue_failed'] as const;

function Code({ children }: { children: string }) {
  return <pre className="mt-3 overflow-x-auto rounded-lg border border-border bg-muted/50 p-3 font-mono text-xs leading-relaxed">{children}</pre>;
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mt-10 scroll-mt-20">
      <h2 className="text-xl font-extrabold tracking-tight">{title}</h2>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-muted-foreground [&_strong]:text-foreground">{children}</div>
    </section>
  );
}

/**
 * The developer hub: an API key for one company first (quick start, scopes,
 * limits, errors, MCP), then "Billanta for platforms", how a shop or
 * booking system connects companies over OAuth and sends paid orders as
 * invoices. The endpoint list itself is /developers/api. The only JSON-LD is
 * the FAQ at the end: a breadcrumb would be two rungs (site > page), which
 * is worth nothing.
 */
export default async function DevelopersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('developers');
  const tPlan = await getTranslations('billing.planNames');
  const tFaq = await getTranslations('pageFaq');
  const api = publicApiBase();
  const authorizeUrl = `${SITE_URL}/${locale}/oauth/authorize`;
  const currency = defaultCurrency(locale);
  const money = (n: number) => new Intl.NumberFormat(intlLocale(locale), { style: 'currency', currency, maximumFractionDigits: 0 }).format(n);
  const number = (n: number) => new Intl.NumberFormat(intlLocale(locale)).format(n);
  const pack = PACKS.api_requests;
  const faq = faqEntries(tFaq, 'developers', {
    plan: tPlan(FEATURE_MIN_PLAN.api_keys),
    hooksPlan: tPlan(FEATURE_MIN_PLAN.webhooks),
    start: number(PLAN_LIMITS.api_requests.start),
    startName: tPlan('start'),
    plus: number(PLAN_LIMITS.api_requests.plus),
    plusName: tPlan('plus'),
    business: number(PLAN_LIMITS.api_requests.business),
    businessName: tPlan('business'),
    units: number(pack.units),
    packPrice: money(pack.price[currency])
  });

  const firstCurl = `curl ${api}/api/v1/invoices \\
  -H "Authorization: Bearer sk_live_…"`;

  const draftCurl = `curl -X POST ${api}/api/v1/invoices \\
  -H "Authorization: Bearer sk_live_…" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: 3f1c…" \\
  -d '{
    "contact_id": "…",
    "currency": "CZK",
    "line_items": [
      { "description": "Consulting", "quantity": 2, "unit": "h", "unit_price": 1500, "vat_rate": 21 }
    ]
  }'`;

  const quotaBody = `{
  "error": "api_quota_exceeded",
  "message": "…",
  "limit": 1000,
  "used": 1000,
  "plan": "plus",
  "pack": "api_requests"
}`;

  const mcpCommand = `claude mcp add --transport http billanta ${api}/api/v1/mcp --header "Authorization: Bearer sk_live_..."`;

  const authorizeExample = `${authorizeUrl}
  ?response_type=code
  &client_id=bcl_…
  &redirect_uri=https://shop.example.com/billanta/callback
  &scope=read%20write%20invoices:issue_orders
  &state=RANDOM_STATE
  &code_challenge=BASE64URL(SHA256(code_verifier))
  &code_challenge_method=S256`;

  const tokenCurl = `curl ${api}/api/v1/oauth/token \\
  -u "bcl_…:bcs_…" \\
  -d grant_type=authorization_code \\
  -d code=bac_… \\
  -d redirect_uri=https://shop.example.com/billanta/callback \\
  -d code_verifier=…`;

  const tokenResponse = `{
  "access_token": "bat_…",
  "token_type": "Bearer",
  "expires_in": 3600,
  "refresh_token": "brt_…",
  "scope": "read write invoices:issue_orders"
}`;

  const refreshCurl = `curl ${api}/api/v1/oauth/token \\
  -u "bcl_…:bcs_…" \\
  -d grant_type=refresh_token \\
  -d refresh_token=brt_…`;

  const orderBody = `{
  "order": { "id": "ORD-1042", "paid": true },
  "customer": {
    "name": "Jana Nováková",
    "email": "jana@example.com",
    "country": "CZ"
  },
  "currency": "CZK",
  "line_items": [
    { "description": "VIP membership, 1 month", "quantity": 1, "unit_price": 299, "vat_rate": 21 }
  ],
  "issue": true
}`;

  const orderResponse = `{
  "order_id": "ORD-1042",
  "issued": true,
  "draft_reason": null,
  "replayed": false,
  "invoice": { "id": "…", "status": "paid", "invoiceNumber": "2026-0042", … }
}`;

  const nodeExample = `const res = await fetch("${api}/api/v1/invoices/from-order", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${accessToken}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    order: { id: order.id, paid: true },
    customer: { name: order.customerName, email: order.customerEmail },
    currency: "CZK",
    line_items: order.items.map((i) => ({
      description: i.title,
      quantity: i.qty,
      unit_price: i.price,
    })),
    issue: true,
  }),
});
if (res.status === 401) {
  // The access token expired: refresh it and try again.
}
const { issued, draft_reason, invoice } = await res.json();`;

  const orderCurl = `curl ${api}/api/v1/invoices/from-order \\
  -H "Authorization: Bearer bat_…" \\
  -H "Content-Type: application/json" \\
  -d @order.json`;

  const webhookBody = `{
  "event": "invoice_paid",
  "title": "…",
  "body": "…",
  "url": "${SITE_URL}/…",
  "company": "…",
  "sentAt": "2026-12-05T10:00:00.000Z"
}`;

  return (
    <article className="container max-w-3xl py-10 sm:py-14">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(faqLd(faq))} />
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t('title')}</h1>
      <p className="mt-3 text-lg text-muted-foreground">{t('lead')}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Link href="/developers/api" className={buttonClass.primary}>
          <BookOpen className="h-4 w-4" />
          {t('apiReference')}
        </Link>
        <a href={`${api}${SPEC_PATH}`} download="billanta-openapi.json" className={buttonClass.secondary}>
          <Download className="h-4 w-4" />
          {t('openapi.download')}
        </a>
      </div>

      <nav aria-label={t('toc.label')} className="mt-8 rounded-xl border border-border bg-card p-4 text-sm">
        <p className="font-bold">{t('toc.label')}</p>
        <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
          {(['quickstart', 'auth', 'scopes', 'limits', 'errors', 'mcp', 'webhooks', 'openapi', 'platforms', 'versioning'] as const).map((id) => (
            <li key={id}>
              <a href={`#${id}`} className="text-muted-foreground hover:text-primary">
                {t(`toc.${id}`)}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <Section id="quickstart" title={t('quickstart.title')}>
        <ol className="list-decimal space-y-2 pl-5">
          <li>{t('quickstart.step1')}</li>
          <li>{t('quickstart.step2')}</li>
          <li>{t('quickstart.step3')}</li>
        </ol>
        <Code>{firstCurl}</Code>
        <p>{t('quickstart.draft')}</p>
        <Code>{draftCurl}</Code>
        <p>{t('quickstart.review')}</p>
      </Section>

      <Section id="auth" title={t('auth.title')}>
        <p>{t('auth.body')}</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>{t('auth.key')}</li>
          <li>{t('auth.oauth')}</li>
        </ul>
        <p>{t('auth.cannot')}</p>
        <ul className="list-disc space-y-1.5 pl-5">
          {KEY_LIMITS.map((key) => (
            <li key={key}>{t(`auth.limits.${key}`)}</li>
          ))}
        </ul>
      </Section>

      <Section id="scopes" title={t('scopes.title')}>
        <ul className="space-y-2">
          <li>
            <code className="font-mono text-xs text-foreground">read</code> – {t('scopes.read')}
          </li>
          <li>
            <code className="font-mono text-xs text-foreground">write</code> – {t('scopes.write')}
          </li>
          <li>
            <code className="font-mono text-xs text-foreground">invoices:issue_orders</code> – {t('scopes.issueOrders')}
          </li>
        </ul>
        <p>{t('scopes.keys')}</p>
      </Section>

      <Section id="limits" title={t('limits.title')}>
        <p>{t('limits.body')}</p>
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50 text-foreground">
              <tr>
                <th className="px-3 py-2 font-semibold">{t('limits.plan')}</th>
                <th className="px-3 py-2 font-semibold">{t('limits.perMonth')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {PLANS.map((plan) => (
                <tr key={plan.key}>
                  <td className="px-3 py-2 text-foreground">{tPlan(plan.key)}</td>
                  <td className="px-3 py-2">{PLAN_LIMITS.api_requests[plan.key] ? number(PLAN_LIMITS.api_requests[plan.key]) : t('limits.none')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>{t('limits.pack', { units: number(pack.units), price: money(pack.price[currency]) })}</p>
        <p>{t('limits.over')}</p>
        <Code>{quotaBody}</Code>
        <p>
          {t('limits.pricing')}{' '}
          <Link href="/pricing" className="font-semibold text-primary hover:underline">
            {t('limits.pricingLink')}
          </Link>
        </p>
      </Section>

      <Section id="errors" title={t('errors.title')}>
        <p>{t('errors.body')}</p>
        <ul className="space-y-1.5">
          {ERROR_CODES.map((code) => (
            <li key={code}>{t(`errors.${code}`)}</li>
          ))}
        </ul>
        <p>{t('errors.lists')}</p>
      </Section>

      <Section id="mcp" title={t('mcp.title')}>
        <p>{t('mcp.body')}</p>
        <Code>{mcpCommand}</Code>
        <p>{t('mcp.more')}</p>
      </Section>

      <Section id="webhooks" title={t('webhooks.title')}>
        <p>{t('webhooks.body')}</p>
        <Code>{webhookBody}</Code>
        <p>{t('webhooks.delivery')}</p>
        <p>{t('webhooks.events')}</p>
        <ul className="flex flex-wrap gap-1.5">
          {NOTIFICATION_EVENTS.map((event) => (
            <li key={event}>
              <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">{event}</code>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="openapi" title={t('openapi.title')}>
        <p>{t('openapi.body')}</p>
        <p className="break-all">
          <code className="font-mono text-xs text-foreground">{`${api}${SPEC_PATH}`}</code>
        </p>
        <p>{t('openapi.sdk')}</p>
        <p>
          <a href={`${api}/api/docs`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
            <ExternalLink className="h-4 w-4" />
            {t('openapi.console')}
          </a>
        </p>
      </Section>

      <section id="platforms" className="mt-14 scroll-mt-20 border-t border-border pt-10">
        <h2 className="text-2xl font-extrabold tracking-tight">{t('platforms.title')}</h2>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{t('platforms.lead')}</p>
        <div className="mt-4">
          <Link href="/contact" className={buttonClass.secondary}>
            {t('cta')}
          </Link>
        </div>
      </section>

      <Section id="register" title={t('register.title')}>
        <p>{t('register.body')}</p>
        <p>{t('register.keys')}</p>
      </Section>

      <Section id="oauth" title={t('oauth.title')}>
        <p>{t('oauth.intro')}</p>
        <ol className="list-decimal space-y-2 pl-5">
          <li>{t('oauth.step1')}</li>
          <li>{t('oauth.step2')}</li>
          <li>{t('oauth.step3')}</li>
          <li>{t('oauth.step4')}</li>
        </ol>
        <Code>{authorizeExample}</Code>
        <p>{t('oauth.token')}</p>
        <Code>{tokenCurl}</Code>
        <Code>{tokenResponse}</Code>
        <p>{t('oauth.refresh')}</p>
        <Code>{refreshCurl}</Code>
        <p>{t('oauth.revoke')}</p>
      </Section>

      <Section id="from-order" title={t('fromOrder.title')}>
        <p>{t('fromOrder.body')}</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>{t('fromOrder.fieldOrder')}</li>
          <li>{t('fromOrder.fieldCustomer')}</li>
          <li>{t('fromOrder.fieldIssue')}</li>
          <li>{t('fromOrder.fieldRest')}</li>
        </ul>
        <Code>{orderBody}</Code>
        <p>{t('fromOrder.response')}</p>
        <Code>{orderResponse}</Code>
      </Section>

      <Section id="idempotency" title={t('idempotency.title')}>
        <p>{t('idempotency.body')}</p>
      </Section>

      <Section id="issuing" title={t('issuing.title')}>
        <p>{t('issuing.body')}</p>
        <p>{t('issuing.reasonsIntro')}</p>
        <ul className="space-y-1.5">
          {DRAFT_REASONS.map((reason) => (
            <li key={reason}>
              <code className="font-mono text-xs text-foreground">{reason}</code> – {t(`reasons.${reason}`)}
            </li>
          ))}
        </ul>
      </Section>

      <Section id="examples" title={t('examples.title')}>
        <p>{t('examples.node')}</p>
        <Code>{nodeExample}</Code>
        <p>{t('examples.curl')}</p>
        <Code>{orderCurl}</Code>
      </Section>

      <Section id="versioning" title={t('versioning.title')}>
        <p>{t('versioning.body')}</p>
        <p>
          <Link href="/changelog" className="font-semibold text-primary hover:underline">
            {t('versioning.changelog')}
          </Link>
          {' · '}
          <Link href="/contact" className="font-semibold text-primary hover:underline">
            {t('versioning.support')}
          </Link>
        </p>
      </Section>

      <FaqList title={tFaq('title')} faq={faq} />
    </article>
  );
}
