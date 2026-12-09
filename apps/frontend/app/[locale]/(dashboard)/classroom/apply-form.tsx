'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { Banner } from '@/components/banner';
import { buttonClass, inputClass } from '@/components/modal';
import { SCHOOL_LEVELS } from '@/lib/classroom';
import { lookupCompanyById } from '@/lib/company-lookup-actions';
import { applyAsTeacher } from './actions';

/** A country the school may be in, with the label of its official ID (null: CZ / SK, or no such ID in the pack). */
export interface ApplyCountry {
  code: string;
  name: string;
  idLabel: string | null;
}

/**
 * The teacher application: the school (CZ / SK by IČO, which the registry
 * fills in; elsewhere by name, website and an optional official ID), who the
 * teacher is, and the click-through school terms. Approval is instant on a
 * verified school domain, else Billanta staff look; a school abroad always
 * waits for them the first time.
 */
export function ApplyForm({ countries, initialCountry }: { countries: ApplyCountry[]; initialCountry: string }) {
  const t = useTranslations('classroom.apply');
  const tErr = useTranslations('classroom.errors');
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [country, setCountry] = useState(initialCountry);
  const home = country === 'CZ' || country === 'SK';
  const idLabel = countries.find((c) => c.code === country)?.idLabel ?? null;
  const [ico, setIco] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [address, setAddress] = useState('');
  const [looking, setLooking] = useState(false);

  async function lookup() {
    setLooking(true);
    if (country !== 'CZ' && country !== 'SK') return;
    const result = await lookupCompanyById(ico, country);
    setLooking(false);
    if (!result.ok) return;
    setSchoolName(result.data.name);
    setAddress([result.data.street, [result.data.postalCode, result.data.city].filter(Boolean).join(' ')].filter(Boolean).join(', '));
  }

  function submit(form: FormData) {
    setError(null);
    const expected = Number(form.get('expectedStudents'));
    start(async () => {
      const result = await applyAsTeacher({
        country,
        // At home the IČO; abroad an optional ID, which the backend normalises.
        ico: home ? ico.replace(/\s+/g, '') : ico.trim() || undefined,
        schoolName: schoolName.trim(),
        level: String(form.get('level')),
        address: address.trim() || undefined,
        webUrl: String(form.get('webUrl') ?? '').trim() || undefined,
        name: String(form.get('name') ?? '').trim(),
        subject: String(form.get('subject') ?? '').trim() || undefined,
        expectedStudents: Number.isInteger(expected) && expected > 0 ? expected : undefined,
        acceptTerms: true
      });
      if (!result.ok) {
        setError(tErr.has(result.error) ? tErr(result.error) : tErr('generic'));
        return;
      }
      router.refresh();
    });
  }

  return (
    <form action={submit} className="mt-6 space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5">
      <div>
        <h2 className="text-lg font-bold">{t('title')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('intro')}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
        <label className="block text-sm font-medium">
          {t('country')}
          <select value={country} onChange={(e) => setCountry(e.target.value)} className={`${inputClass} mt-1`}>
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        {home ? (
          <label className="block text-sm font-medium">
            {t('ico')}
            <span className="mt-1 flex gap-2">
              <input
                value={ico}
                onChange={(e) => setIco(e.target.value)}
                onBlur={() => /^\d{8}$/.test(ico.replace(/\s+/g, '')) && !schoolName && void lookup()}
                inputMode="numeric"
                required
                pattern="\s*\d{6,8}\s*"
                className={inputClass}
              />
              <button type="button" onClick={() => void lookup()} disabled={looking} className={buttonClass.secondary}>
                {t('lookup')}
              </button>
            </span>
          </label>
        ) : (
          <label className="block text-sm font-medium">
            {idLabel ? t('officialId', { label: idLabel }) : t('officialIdGeneric')}
            <input value={ico} onChange={(e) => setIco(e.target.value)} maxLength={60} className={`${inputClass} mt-1`} />
            <span className="mt-1 block text-xs font-normal text-muted-foreground">{t('officialIdHint')}</span>
          </label>
        )}
      </div>
      {!home && (
        <Banner tone="info" title={t('abroad.title')}>
          {t('abroad.body')}
        </Banner>
      )}
      <label className="block text-sm font-medium">
        {t('schoolName')}
        <input value={schoolName} onChange={(e) => setSchoolName(e.target.value)} required maxLength={200} className={`${inputClass} mt-1`} />
      </label>
      <label className="block text-sm font-medium">
        {t('address')}
        <input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={300} className={`${inputClass} mt-1`} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          {t('level')}
          <select name="level" defaultValue="ss" className={`${inputClass} mt-1`}>
            {SCHOOL_LEVELS.map((l) => (
              <option key={l} value={l}>
                {t(`levels.${l}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium">
          {t('webUrl')}
          {/* Without a registry, the website is what staff check a school abroad against. */}
          <input name="webUrl" type="url" required={!home} maxLength={300} placeholder="https://" className={`${inputClass} mt-1`} />
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          {t('name')}
          <input name="name" required maxLength={120} autoComplete="name" className={`${inputClass} mt-1`} />
        </label>
        <label className="block text-sm font-medium">
          {t('subject')}
          <input name="subject" maxLength={120} className={`${inputClass} mt-1`} />
        </label>
      </div>
      <label className="block text-sm font-medium sm:w-1/2">
        {t('expectedStudents')}
        <input name="expectedStudents" type="number" min={1} max={2000} className={`${inputClass} mt-1`} />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" required className="mt-1" />
        <span>
          {t.rich('terms', {
            link: (chunks) => (
              // The school contract is drafted in docs/classroom-dpa-draft.md; the page says so until it is published.
              <Link href="/legal/school-contract" target="_blank" className="font-semibold text-primary hover:underline">
                {chunks}
              </Link>
            )
          })}
        </span>
      </label>
      <p className="text-xs text-muted-foreground">{t('emailHint')}</p>
      {error && <Banner tone="err" title={error} />}
      <button type="submit" disabled={pending} className={buttonClass.primary}>
        {t('submit')}
      </button>
    </form>
  );
}
