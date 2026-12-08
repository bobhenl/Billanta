'use client';

import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Banner } from '@/components/banner';
import { buttonClass } from '@/components/modal';
import { Link } from '@/i18n/navigation';

const PADDLE_JS = 'https://cdn.paddle.com/paddle/v2/paddle.js';

interface PaddleEvent {
  name?: string;
}
interface PaddleGlobal {
  Environment: { set(env: 'sandbox' | 'production'): void };
  Initialize(options: {
    token: string;
    checkout?: { settings?: { displayMode?: 'overlay'; successUrl?: string } };
    eventCallback?: (event: PaddleEvent) => void;
  }): void;
  Checkout: { open(options: { transactionId: string }): void };
}

declare global {
  interface Window {
    Paddle?: PaddleGlobal;
  }
}

// Paddle.Initialize may run once per page; React's strict mode runs effects twice.
let initialized = false;

function loadPaddle(): Promise<PaddleGlobal> {
  if (window.Paddle) return Promise.resolve(window.Paddle);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = PADDLE_JS;
    script.async = true;
    script.onload = () => (window.Paddle ? resolve(window.Paddle) : reject(new Error('paddle_missing')));
    script.onerror = () => reject(new Error('paddle_load_failed'));
    document.head.appendChild(script);
  });
}

/**
 * Loads Paddle.js and lets it open the overlay for `?_ptxn=`. Paddle sends
 * the buyer to the billing page once paid; closing the overlay goes back
 * there too. The plan itself switches on from the webhook, not from here.
 */
export function PaddleCheckout({
  token,
  sandbox,
  locale,
  kind = 'plan',
}: {
  token: string | null;
  sandbox: boolean;
  locale: string;
  /** A pack returns to the add-ons section with its own query, as Stripe's pack Checkout does. */
  kind?: 'plan' | 'pack';
}) {
  const t = useTranslations('paddleCheckout');
  const [state, setState] = useState<'loading' | 'open' | 'failed' | 'missing'>('loading');
  const [transactionId, setTransactionId] = useState<string | null>(null);
  const completed = useRef(false);

  useEffect(() => {
    const txn = new URLSearchParams(window.location.search).get('_ptxn');
    if (!token || !txn || !/^txn_[a-z0-9]+$/i.test(txn)) {
      setState('missing');
      return;
    }
    setTransactionId(txn);
    const billing = `${window.location.origin}/${locale}/billing`;
    const back = (result: 'success' | 'canceled') =>
      kind === 'pack' ? `${billing}?pack=${result}#addons` : `${billing}?checkout=${result}`;
    loadPaddle()
      .then((paddle) => {
        if (!initialized) {
          initialized = true;
          if (sandbox) paddle.Environment.set('sandbox');
          // With `_ptxn` in the address, Initialize opens the checkout by itself.
          paddle.Initialize({
            token,
            checkout: { settings: { displayMode: 'overlay', successUrl: back('success') } },
            eventCallback: (event) => {
              if (event.name === 'checkout.completed') completed.current = true;
              if (event.name === 'checkout.closed' && !completed.current) window.location.assign(back('canceled'));
            },
          });
        }
        setState('open');
      })
      .catch(() => setState('failed'));
  }, [token, sandbox, locale, kind]);

  if (state === 'missing') {
    return (
      <>
        <Banner tone="err" title={token ? t('missingTransaction') : t('notConfigured')} className="mt-4" />
        <Link href="/billing" className={`${buttonClass.secondary} mt-4`}>
          {t('back')}
        </Link>
      </>
    );
  }

  return (
    <>
      {state === 'failed' ? (
        <Banner tone="err" title={t('loadFailed')} className="mt-4" />
      ) : (
        <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          {state === 'loading' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {t('opening')}
        </p>
      )}
      <div className="mt-6 flex flex-wrap gap-3">
        {state === 'open' && transactionId && (
          <button type="button" onClick={() => window.Paddle?.Checkout.open({ transactionId })} className={buttonClass.primary}>
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            {t('reopen')}
          </button>
        )}
        <Link href="/billing" className={buttonClass.secondary}>
          {t('back')}
        </Link>
      </div>
    </>
  );
}
