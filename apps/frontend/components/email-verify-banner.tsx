'use client';

import { useState, useTransition } from 'react';
import { X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Banner } from '@/components/banner';
import { toast } from '@/components/toaster';
import { resendVerificationEmail } from '@/lib/email-verification-actions';
import { VERIFY_BANNER_DISMISSED_COOKIE, VERIFY_BANNER_DISMISS_SECONDS } from '@/lib/email-verify-banner';
import { buttonClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';

/**
 * Reminder for an account whose address was never confirmed. Nothing is
 * blocked; the banner only offers the link again. Closing it sets a cookie,
 * so the server leaves it out (no flash) for a week.
 */
export function EmailVerifyBanner({ email, className }: { email: string; className?: string }) {
  const t = useTranslations('emailVerify');
  const locale = useLocale();
  const [open, setOpen] = useState(true);
  const [sent, setSent] = useState(false);
  const [pending, startTransition] = useTransition();

  if (!open) return null;

  const dismiss = () => {
    document.cookie = `${VERIFY_BANNER_DISMISSED_COOKIE}=1; path=/; max-age=${VERIFY_BANNER_DISMISS_SECONDS}; samesite=lax`;
    setOpen(false);
  };

  const resend = () =>
    startTransition(async () => {
      const result = await resendVerificationEmail(locale).catch(() => 'failed' as const);
      if (result === 'sent') {
        setSent(true);
        toast(t('sent', { email }));
      } else if (result === 'already_verified') {
        toast(t('alreadyVerified'));
        setOpen(false);
      } else if (result === 'rate_limited') {
        toast({ text: t('rateLimited'), tone: 'err' });
      } else {
        toast({ text: t('failed'), tone: 'err' });
      }
    });

  return (
    <Banner
      tone="warn"
      title={t('title')}
      className={cn('mb-4', className)}
      action={
        <button
          type="button"
          onClick={dismiss}
          aria-label={t('dismiss')}
          title={t('dismiss')}
          className="-m-1 rounded-md p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      }
    >
      <p>{t('body', { email })}</p>
      <button type="button" onClick={resend} disabled={pending || sent} className={cn(buttonClass.secondary, 'mt-2 px-3 py-1 text-xs')}>
        {sent ? t('resent') : pending ? t('sending') : t('resend')}
      </button>
    </Banner>
  );
}
