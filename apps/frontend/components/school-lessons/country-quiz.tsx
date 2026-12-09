'use client';

import { useEffect, useState } from 'react';
import { useMarketingCountry } from '@/components/marketing-country';
import { useIsTeacher } from '@/lib/use-is-teacher';
import type { LessonCountryQuestions } from '@/lib/lesson-country-quiz';
import { inputClass } from '@/lib/ui-classes';

export interface CountryQuizLabels {
  pick: string;
  answer: string;
  locked: string;
}

/**
 * The lesson's exercise with the numbers of another country. Like the
 * worksheet, only the questions are in the page; a teacher's browser fetches
 * the answers for the picked country (app/api/school-lessons/answers).
 */
export function LessonCountryQuiz({
  slug,
  locale,
  countries,
  initial,
  labels
}: {
  slug: string;
  locale: string;
  countries: LessonCountryQuestions[];
  initial: string;
  labels: CountryQuizLabels;
}) {
  // A teacher from one of the listed countries starts on their own, unless they already picked another.
  const { chosen } = useMarketingCountry(initial);
  const [code, setCode] = useState(() => (chosen && countries.some((c) => c.code === chosen) ? chosen : initial));
  const [picked, setPicked] = useState(false);
  const teacher = useIsTeacher();
  useEffect(() => {
    if (!picked && chosen && countries.some((c) => c.code === chosen)) setCode(chosen);
  }, [chosen, picked, countries]);
  const [answers, setAnswers] = useState<Record<string, string[] | null>>({});
  const current = countries.find((c) => c.code === code) ?? countries[0]!;

  useEffect(() => {
    if (teacher !== 'teacher' || current.code in answers) return;
    let live = true;
    const query = new URLSearchParams({ slug, locale, country: current.code });
    fetch(`/api/school-lessons/answers?${query}`, { cache: 'no-store' })
      .then((res) => (res.ok ? (res.json() as Promise<{ answers?: unknown }>) : null))
      .then((data) => (Array.isArray(data?.answers) ? (data.answers as string[]) : null))
      .catch(() => null)
      .then((a) => live && setAnswers((prev) => ({ ...prev, [current.code]: a })));
    return () => {
      live = false;
    };
  }, [teacher, current.code, answers, slug, locale]);

  const shown = teacher === 'teacher' ? answers[current.code] : null;
  return (
    <>
      <label className="block max-w-xs print:hidden">
        <span className="text-sm font-medium">{labels.pick}</span>
        <select
          className={`${inputClass} mt-1`}
          value={current.code}
          onChange={(e) => {
            setPicked(true);
            setCode(e.target.value);
          }}
        >
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      <p className="hidden font-semibold print:block">{current.label}</p>
      <ol className="list-decimal space-y-5 pl-5">
        {current.questions.map((q, i) => (
          <li key={q} className="break-inside-avoid">
            <p className="font-medium">{q}</p>
            <div className="answer-lines hidden print:block" aria-hidden="true" />
            {shown?.[i] && (
              <details className="teacher-only mt-2 rounded-xl border border-border bg-card px-3 py-2">
                <summary className="cursor-pointer text-sm font-semibold text-primary">{labels.answer}</summary>
                <p className="mt-2">{shown[i]}</p>
              </details>
            )}
          </li>
        ))}
      </ol>
      {teacher === 'other' && <p className="text-muted-foreground print:hidden">{labels.locked}</p>}
    </>
  );
}
