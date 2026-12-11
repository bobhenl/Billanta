'use client';

import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { signIn } from 'next-auth/react';
import { Link, useRouter } from '@/i18n/navigation';
import { buttonClass, inputClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';
import { TOS_VERSION } from '@/lib/tos';
import { PasswordInput } from '@/components/password-input';
import { useTurnstile } from '@/components/turnstile';
import { namePlaceholderParts } from '@/lib/country-ui';

// Signup gates on this exact ToS version (see lib/tos.ts).

/**
 * Signup form – name or company name (a sole trader just types their own), email, password, and a required, NOT
 * preselected ToS checkbox (blueprint §9's "signup gate"). This is a client
 * component because the submit button's disabled state depends on live
 * checkbox state.
 *
 * Real network wiring: POSTs to `POST /api/auth/register` (this app's own
 * route handler, `app/api/auth/register/route.ts`) which hashes the
 * password and creates the `users` row, then signs the new user in via
 * NextAuth's Credentials provider and redirects to the dashboard.
 *
 * GAP (see `app/api/auth/register/route.ts`'s doc comment for the full
 * explanation): `companyName` and the `tosVersionAccepted`/`acceptedAt`
 * pair are still collected and sent, but the backend cannot yet log a
 * `tos_acceptances` row or create a tenant from them – tenant bootstrap
 * (`TenantsService.signup()`) is a separate, not-yet-implemented task. This
 * form's own ToS-acceptance gating logic (the required, non-preselected
 * checkbox) is unchanged and still enforced client-side regardless.
 */
export function SignupForm({ audience = null, country = 'CZ' }: { audience?: 'accountant' | 'teacher' | null; country?: string }) {
  // Outside CZ / SK: no OSVČ / IČO wording, and local example names with the local legal form.
  const sample = namePlaceholderParts(country);
  const t = useTranslations('auth.signup');
  const locale = useLocale();
  const router = useRouter();

  const [managesClients, setManagesClients] = useState(audience === 'accountant');
  const [isTeacher, setIsTeacher] = useState(audience === 'teacher');
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordAgain, setPasswordAgain] = useState('');
  const [tosAccepted, setTosAccepted] = useState(false); // deliberately NOT preselected
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const captcha = useTurnstile('signup');
  const form = useRef<HTMLFormElement>(null);
  // A refused captcha is tried once more by itself with a fresh token: the
  // visitor did nothing wrong (an expired token, or our server too slow to ask
  // Cloudflare), and on 11 Dec 2026 a real visitor gave up after two
  // "did not pass" errors. 'waiting' means a new token is on its way.
  const [autoRetry, setAutoRetry] = useState<'none' | 'waiting' | 'used'>('none');
  // Sent before the check finished: the form goes out by itself once the token arrives.
  const [queued, setQueued] = useState(false);

  useEffect(() => {
    if (!queued || !captcha.token) return;
    setQueued(false);
    setError(null);
    form.current?.requestSubmit();
  }, [queued, captcha.token]);

  // While waiting, say what is needed: a tick on Cloudflare's checkbox, or just a moment.
  useEffect(() => {
    if (queued || autoRetry === 'waiting') setError(captcha.interactive ? captcha.message('tickBox') : queued ? captcha.message('pending') : null);
  }, [queued, autoRetry, captcha.interactive, captcha.message]);

  useEffect(() => {
    if (autoRetry !== 'waiting') return;
    if (captcha.token) {
      setAutoRetry('used');
      form.current?.requestSubmit();
      return;
    }
    // The visitor has a checkbox to tick: no deadline, the message above says so.
    if (captcha.interactive) return;
    // Cloudflare wants a tick, or never answers: hand the form back.
    const giveUp = setTimeout(() => {
      setAutoRetry('used');
      setSubmitting(false);
      setError(captcha.message('expired'));
    }, 20_000);
    return () => clearTimeout(giveUp);
  }, [autoRetry, captcha.token, captcha.interactive, captcha.message]);

  const canSubmit = tosAccepted && !submitting;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tosAccepted) return; // belt-and-braces guard alongside the disabled submit button
    if (password !== passwordAgain) {
      setError(t('passwordMismatch'));
      return;
    }
    if (!captcha.ready) {
      setQueued(true);
      return;
    }

    setSubmitting(true);
    setError(null);

    const payload = {
      companyName,
      email,
      password,
      // blueprint §9 `tos_acceptances` audit fields – currently unused by
      // the backend, see this file's doc comment.
      tosVersionAccepted: TOS_VERSION,
      // The same checkbox confirms the age (18+, see tosLabel); the route
      // refuses a signup without it.
      adultConfirmed: tosAccepted,
      acceptedAt: new Date().toISOString(),
      managesClients,
      isTeacher,
      turnstileToken: captcha.token,
      // The language of the address-confirmation e-mail.
      locale
    };

    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string; reason?: string } | null;
        // A token counts once, whatever the answer was.
        if (captcha.enabled) captcha.reset();
        if (body?.error === 'captcha_failed' && body.reason !== 'missing' && autoRetry === 'none') {
          // Keep the button busy; the effect above submits again once the new token arrives.
          setAutoRetry('waiting');
          return;
        }
        setError(
          body?.error === 'captcha_failed'
            ? captcha.message(body.reason)
            : body?.error === 'email_taken'
              ? t('emailTakenError')
              : response.status === 429
                ? t('rateLimitedError')
                : t('genericError')
        );
        setSubmitting(false);
        return;
      }

      // Auto sign-in right after registration, then a few setup questions
      // (/welcome) – avoids making them re-enter credentials they just typed.
      const result = await signIn('credentials', { email, password, redirect: false });
      if (result?.error) {
        setError(t('genericError'));
        setSubmitting(false);
        return;
      }

      router.push('/welcome');
    } catch {
      setError(t('genericError'));
      setSubmitting(false);
    }
  }

  return (
    <div className="rounded-lg border border-border bg-card p-6 shadow-sm">
      <h1 className="text-2xl font-semibold tracking-tight text-card-foreground">{t('title')}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{t('subtitle')}</p>

      {/* POST so a submit before hydration never puts the fields in the URL. */}
      <form ref={form} method="post" className="mt-6 flex flex-col gap-4" onSubmit={handleSubmit}>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="companyName" className="text-sm font-medium">
            {t('companyNameLabel')}
          </label>
          <input
            id="companyName"
            name="companyName"
            type="text"
            required
            autoComplete="organization"
            aria-describedby="companyNameHint"
            placeholder={sample ? t('companyNamePlaceholderGeneric', sample) : t('companyNamePlaceholder')}
            value={companyName}
            onChange={(event) => setCompanyName(event.target.value)}
            className={`min-h-10 ${inputClass}`}
          />
          <p id="companyNameHint" className="text-xs text-muted-foreground">{t(sample ? 'companyNameHintGeneric' : 'companyNameHint')}</p>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="email" className="text-sm font-medium">
            {t('emailLabel')}
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder={t('emailPlaceholder')}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={`min-h-10 ${inputClass}`}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="password" className="text-sm font-medium">
            {t('passwordLabel')}
          </label>
          <PasswordInput
            id="password"
            name="password"
            required
            minLength={8}
            maxLength={72}
            autoComplete="new-password"
            placeholder={t('passwordPlaceholder')}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={`min-h-10 ${inputClass}`}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="passwordAgain" className="text-sm font-medium">
            {t('passwordAgainLabel')}
          </label>
          <PasswordInput
            id="passwordAgain"
            name="passwordAgain"
            required
            minLength={8}
            maxLength={72}
            autoComplete="new-password"
            value={passwordAgain}
            onChange={(event) => setPasswordAgain(event.target.value)}
            aria-invalid={passwordAgain.length > 0 && passwordAgain !== password}
            aria-describedby="passwordAgainHint"
            className={`min-h-10 ${inputClass}`}
          />
          {passwordAgain.length >= password.length && passwordAgain.length > 0 && passwordAgain !== password && (
            <p id="passwordAgainHint" className="text-xs text-destructive">{t('passwordMismatch')}</p>
          )}
        </div>

        {/* Required, non-preselected ToS acceptance checkbox – blueprint §9
            "signup gate". The submit button stays disabled until this is
            checked; `t.rich` renders the `<tos>` and `<dpa>` tags from the
            message catalog as links to /legal/terms and /legal/dpa. The
            label also confirms the user signs up as a business (B2B only). */}
        {/* The whole bordered box is the tap target, not just the 16px box. */}
        <label
          htmlFor="tosAccepted"
          className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 text-sm text-muted-foreground transition-colors hover:bg-accent/40 has-[:checked]:border-primary/50 has-[:checked]:bg-accent/40"
        >
          <input
            id="tosAccepted"
            name="tosAccepted"
            type="checkbox"
            required
            checked={tosAccepted}
            onChange={(event) => setTosAccepted(event.target.checked)}
            className="mt-px h-5 w-5 shrink-0 cursor-pointer accent-primary"
          />
          <span>
            {t.rich('tosLabel', {
              tos: (chunks) => (
                <Link
                  href="/legal/terms"
                  target="_blank"
                  className="font-medium text-foreground underline underline-offset-2 hover:no-underline"
                >
                  {chunks}
                </Link>
              ),
              dpa: (chunks) => (
                <Link
                  href="/legal/dpa"
                  target="_blank"
                  className="font-medium text-foreground underline underline-offset-2 hover:no-underline"
                >
                  {chunks}
                </Link>
              )
            })}
          </span>
        </label>

        {/* Optional, so both start unticked unless the visitor came from the
            accountants or schools page (`?for=`). They only tailor what the
            app shows; nothing is unlocked by them. */}
        <details className="border-t border-border pt-3" open={managesClients || isTeacher}>
          <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">{t('aboutYouLegend')}</summary>
          <div className="mt-3 flex flex-col gap-2">
          <label htmlFor="managesClients" className="flex cursor-pointer items-start gap-3 py-1 text-sm text-muted-foreground">
            <input
              id="managesClients"
              name="managesClients"
              type="checkbox"
              checked={managesClients}
              onChange={(event) => setManagesClients(event.target.checked)}
              className="mt-px h-5 w-5 shrink-0 cursor-pointer accent-primary"
            />
            <span>{t('managesClientsLabel')}</span>
          </label>
          <label htmlFor="isTeacher" className="flex cursor-pointer items-start gap-3 py-1 text-sm text-muted-foreground">
            <input
              id="isTeacher"
              name="isTeacher"
              type="checkbox"
              checked={isTeacher}
              onChange={(event) => setIsTeacher(event.target.checked)}
              className="mt-px h-5 w-5 shrink-0 cursor-pointer accent-primary"
            />
            <span>{t('isTeacherLabel')}</span>
          </label>
          </div>
        </details>

        {captcha.widget}

        {error && (
          <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={!canSubmit}
          className={cn(buttonClass.primary, 'mt-2 py-2.5')}
        >
          {t('submit')}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        {t('hasAccount')}{' '}
        <Link href="/login" className="font-medium text-foreground underline underline-offset-2 hover:no-underline">
          {t('loginLink')}
        </Link>
      </p>
    </div>
  );
}
