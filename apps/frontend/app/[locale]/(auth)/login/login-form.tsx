'use client';

import { type FormEvent, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { signIn } from 'next-auth/react';
import { Link, useRouter } from '@/i18n/navigation';
import { buttonClass, inputClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';
import { OAuthButton } from '@/components/oauth-button';
import { PROVIDER_NAMES, type OAuthProviderId } from '@/lib/oauth-providers';
import { PasswordInput } from '@/components/password-input';
import { useTurnstile } from '@/components/turnstile';

/**
 * Login form – email/password via NextAuth's Credentials provider, plus a
 * "Continue with …" button for every configured OAuth provider. Mirrors
 * `(auth)/signup/signup-form.tsx`'s visual conventions (same card, input,
 * and button classes) so the two auth pages read as one consistent flow.
 *
 * Client component: form state (email/password/error/submitting) and the
 * `signIn(...)` calls both require it. `signIn` here comes from
 * `next-auth/react` (the client-side API, backed by the `SessionProvider`
 * wrapper in `components/session-provider.tsx`) – NOT the `signIn` exported
 * from the root `auth.ts`, which is meant for server actions/route handlers.
 */
export function LoginForm({ providers, next }: { providers: OAuthProviderId[]; next?: string | null }) {
  const t = useTranslations('auth.login');
  const locale = useLocale();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The server asks for a bot check only after a few failed attempts (auth.ts).
  const [needsCaptcha, setNeedsCaptcha] = useState(false);
  const captcha = useTurnstile('login', needsCaptcha);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!captcha.ready) {
      setError(captcha.message('pending'));
      return;
    }
    setSubmitting(true);
    setError(null);

    const result = await signIn('credentials', { email, password, redirect: false, ...(captcha.token ? { turnstileToken: captcha.token } : {}) });

    if (result?.error) {
      // A token counts once, whatever the answer was.
      if (captcha.enabled) captcha.reset();
      if (result.code === 'captcha_required') {
        setError(needsCaptcha ? captcha.message('failed') : captcha.message('required'));
        setNeedsCaptcha(true);
      } else {
        setError(t('error'));
      }
      setSubmitting(false);
      return;
    }

    router.push(next ?? '/dashboard');
  }

  return (
    <div className="rounded-lg border border-border bg-card p-6 shadow-sm">
      <h1 className="text-2xl font-semibold tracking-tight text-card-foreground">{t('title')}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{t('subtitle')}</p>

      {/* POST so a submit before hydration never puts the fields in the URL. */}
      <form method="post" className="mt-6 flex flex-col gap-4" onSubmit={handleSubmit}>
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
            autoComplete="current-password"
            placeholder={t('passwordPlaceholder')}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={`min-h-10 ${inputClass}`}
          />
          {/* After the field, so Tab goes from the e-mail straight to the password. */}
          <Link
            href="/forgot-password"
            className="self-end text-sm font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground hover:no-underline"
          >
            {t('forgotPasswordLink')}
          </Link>
        </div>

        {captcha.widget}

        {error && (
          <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className={cn(buttonClass.primary, 'mt-2 py-2.5')}
        >
          {t('submit')}
        </button>
      </form>

      {/* Only providers with configured credentials (lib/oauth-providers.ts). */}
      {providers.length > 0 && (
        <>
          <div className="mt-6 flex items-center gap-3 text-xs uppercase text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            {t('orContinueWith')}
            <span className="h-px flex-1 bg-border" />
          </div>

          <div className="mt-4 grid gap-2">
            {providers.map((id) => (
              <OAuthButton key={id} provider={id} label={t('continueWith', { provider: PROVIDER_NAMES[id] })} callbackUrl={next ? `/${locale}${next}` : undefined} />
            ))}
          </div>
        </>
      )}

      <p className="mt-6 text-center text-sm text-muted-foreground">
        {t('noAccount')}{' '}
        <Link href="/signup" className="font-medium text-foreground underline underline-offset-2 hover:no-underline">
          {t('signupLink')}
        </Link>
      </p>
    </div>
  );
}
