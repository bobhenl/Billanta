import type { Metadata } from 'next';
import { ExternalLink } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { publicApiBase } from '@/lib/public-api';
import { publicPageMetadata } from '@/lib/seo';
import { SITE_URL } from '@/lib/site';
import { buttonClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';

const PATH = '/developers';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'developers' });
  return publicPageMetadata({ locale, path: PATH, title: t('seoTitle'), description: t('lead') });
}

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
 * "Billanta for platforms": how a shop, marketplace or booking system
 * connects companies over OAuth and sends paid orders as invoices. No
 * JSON-LD: the only honest breadcrumb would be two rungs (site > page),
 * which is worth nothing, and it is not an article or FAQ.
 */
export default async function DevelopersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('developers');
  const api = publicApiBase();
  const authorizeUrl = `${SITE_URL}/${locale}/oauth/authorize`;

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
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t('title')}</h1>
      <p className="mt-3 text-lg text-muted-foreground">{t('lead')}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Link href="/contact" className={buttonClass.primary}>
          {t('cta')}
        </Link>
        <a href={`${api}/api/docs`} target="_blank" rel="noreferrer" className={cn(buttonClass.secondary)}>
          <ExternalLink className="h-4 w-4" />
          {t('apiReference')}
        </a>
      </div>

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

      <Section id="webhooks" title={t('webhooks.title')}>
        <p>{t('webhooks.body')}</p>
        <Code>{webhookBody}</Code>
      </Section>

      <Section id="examples" title={t('examples.title')}>
        <p>{t('examples.node')}</p>
        <Code>{nodeExample}</Code>
        <p>{t('examples.curl')}</p>
        <Code>{orderCurl}</Code>
      </Section>
    </article>
  );
}
