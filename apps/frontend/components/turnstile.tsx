'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

/**
 * Cloudflare Turnstile widget for public forms. Renders nothing while
 * NEXT_PUBLIC_TURNSTILE_SITE_KEY is empty (read at build time), so dev and a
 * build without keys behave as before. The server side is lib/turnstile.ts
 * (Next.js handlers) or apps/backend/src/common/turnstile.ts.
 *
 * `interaction-only`: the widget takes no space and shows a checkbox only
 * when Cloudflare is unsure about the visitor. A token is good for one check
 * and 300 seconds, so a form calls `reset()` after every failed submit.
 */
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';
const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface TurnstileApi {
  render(el: HTMLElement, options: Record<string, unknown>): string;
  remove(id: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

/** Server reasons (`missing`, `expired`, `failed`) plus the form's own `pending`, `tickBox` and `required`. */
const MESSAGES = ['missing', 'expired', 'failed', 'pending', 'tickBox', 'required'] as const;

let scriptLoad: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptLoad ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile missing')));
    script.onerror = () => {
      // Let a later mount try again, e.g. after the visitor allows the script.
      scriptLoad = null;
      script.remove();
      reject(new Error('turnstile blocked'));
    };
    document.head.appendChild(script);
  });
  return scriptLoad;
}

function TurnstileField({
  action,
  onToken,
  onInteractive
}: {
  action: string;
  onToken: (token: string | null) => void;
  onInteractive: (shown: boolean) => void;
}) {
  const t = useTranslations('turnstile');
  const box = useRef<HTMLDivElement>(null);
  const report = useRef(onToken);
  report.current = onToken;
  const shown = useRef(onInteractive);
  shown.current = onInteractive;
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    let id: string | null = null;
    let gone = false;
    loadTurnstile()
      .then((api) => {
        if (gone || !box.current) return;
        id = api.render(box.current, {
          sitekey: SITE_KEY,
          action,
          appearance: 'interaction-only',
          theme: 'auto',
          callback: (token: string) => {
            setBroken(false);
            report.current(token);
          },
          'expired-callback': () => report.current(null),
          // The checkbox appeared: "wait a moment" is then the wrong advice.
          'before-interactive-callback': () => shown.current(true),
          'after-interactive-callback': () => shown.current(false),
          'error-callback': () => {
            setBroken(true);
            report.current(null);
          }
        });
      })
      .catch(() => {
        if (!gone) setBroken(true);
      });
    return () => {
      gone = true;
      if (id) window.turnstile?.remove(id);
    };
  }, [action]);

  return (
    <div>
      <div ref={box} />
      {broken && (
        <p role="alert" className="mt-1 text-sm text-destructive">
          {t('loadFailed')}
        </p>
      )}
    </div>
  );
}

/**
 * State for one form: `widget` goes inside the form, `token` is sent with the
 * submit, `reset()` after a failed submit, and `message(reason)` turns the
 * server's `captcha_failed` reason (or a submit before the check finished)
 * into text. `active: false` keeps the widget out until it is needed, as on
 * the login form.
 */
export function useTurnstile(action: string, active = true) {
  const t = useTranslations('turnstile');
  const [token, setToken] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [interactive, setInteractive] = useState(false);
  const enabled = Boolean(SITE_KEY) && active;

  const reset = useCallback(() => {
    setToken(null);
    setInteractive(false);
    setRound((n) => n + 1);
  }, []);

  const message = useCallback(
    (reason?: string | null) => {
      const key = MESSAGES.find((k) => k === reason) ?? 'failed';
      return t(key === 'pending' && interactive ? 'tickBox' : key);
    },
    [t, interactive]
  );

  return {
    enabled,
    token,
    /** True when the form may be sent: the check is off, or a token is ready. */
    ready: !enabled || Boolean(token),
    /** Cloudflare shows its checkbox and waits for the visitor to tick it. */
    interactive: enabled && interactive && !token,
    reset,
    message,
    widget: enabled ? <TurnstileField key={round} action={action} onToken={setToken} onInteractive={setInteractive} /> : null
  };
}
