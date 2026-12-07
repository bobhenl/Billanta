import { getFormatter, getTranslations } from 'next-intl/server';
import { countryLessonQuiz, countryVatView, localized, type CountryQuizQuestion, type LessonTopic } from '@faktur/cz-compliance';
import { countryName, livePackCountries, sortCountries, toolToday } from '@/lib/tool-countries';

/**
 * The "same exercise for another country" block of a lesson. The lessons
 * teach Czech and Slovak law; for the tax-rule lessons a teacher abroad can
 * pick a live pack country and get questions with that country's numbers.
 * Questions and answers come from the pack (countryLessonQuiz), so nothing
 * here states a rule of its own. Lessons about a Czech process (flat tax,
 * control statement) or about a skill (reminders, bank matching) have no
 * country variant.
 */
export const LESSON_TOPICS: Readonly<Record<string, LessonTopic>> = {
  'invoice-essentials': 'invoice_content',
  'what-is-an-invoice': 'invoice_content',
  'first-invoice': 'invoice_content',
  'vat-payers-and-registries': 'vat_registration',
  'tax-point-and-due-dates': 'tax_point',
  'vat-rates-and-rounding': 'vat_rates',
  'foreign-customers-reverse-charge': 'cross_border'
};

export interface LessonCountryQuestions {
  code: string;
  label: string;
  questions: string[];
}

async function texts(code: string, topic: LessonTopic, locale: string) {
  const date = toolToday();
  const quiz = countryLessonQuiz(code, topic, date);
  if (quiz.length === 0) return [];
  const t = await getTranslations({ locale, namespace: 'schoolLessons.country' });
  const tf = await getTranslations({ locale, namespace: 'tools.countryTools.invoice.fields' });
  const format = await getFormatter({ locale });
  const view = countryVatView(code, date);
  const country = countryName(code, locale);
  const tax = view ? localized(view.name, locale) : '';
  const money = (n: number, currency: string) => format.number(n, { style: 'currency', currency });
  const list = (items: string[]) => new Intl.ListFormat(locale, { type: 'conjunction' }).format(items);
  const day = (d: string) => format.dateTime(new Date(`${d}T12:00:00Z`), { dateStyle: 'long', timeZone: 'UTC' });
  const own = (text: Record<string, string | undefined> & { en: string }) => {
    const lang = Object.keys(text).find((l) => l !== 'en' && text[l]);
    return lang && text[lang] !== text.en ? `${text[lang]} (${text.en})` : text.en;
  };

  const one = (q: CountryQuizQuestion): { q: string; a: string } => {
    switch (q.id) {
      case 'no_tax':
        return { q: t('q.no_tax', { country }), a: t('a.no_tax', { country }) };
      case 'standard_rate':
        return { q: t('q.standard_rate', { country, tax }), a: t('a.standard_rate', { rate: q.rate, tax }) };
      case 'reduced_rates':
        return {
          q: t('q.reduced_rates', { country, tax }),
          a: q.rates.length ? t('a.reduced_rates', { rates: list(q.rates.map((r) => `${r} %`)) }) : t('a.reduced_rates_none')
        };
      case 'tax_from_net':
        return {
          q: t('q.tax_from_net', { tax, rate: q.rate, net: money(q.net, q.currency) }),
          a: t('a.tax_from_net', { tax, amount: money(q.tax, q.currency), gross: money(q.gross, q.currency) })
        };
      case 'tax_from_gross':
        return {
          q: t('q.tax_from_gross', { tax, rate: q.rate, gross: money(q.gross, q.currency) }),
          a: t('a.tax_from_gross', { tax, amount: money(q.tax, q.currency), net: money(q.net, q.currency) })
        };
      case 'registration':
        return { q: t('q.registration', { country, tax }), a: t('a.registration', { tax, amount: money(q.amount, q.currency) }) };
      case 'small_business':
        return {
          q: t('q.small_business', { country, tax }),
          a: t('a.small_business', { amount: money(q.amount, q.currency), note: own(q.note) })
        };
      case 'required_fields':
        return { q: t('q.required_fields', { country }), a: list(q.fields.map((f) => tf(f))) };
      case 'document_title':
        return { q: t('q.document_title', { country }), a: t('a.document_title', { title: own(q.title) }) };
      case 'gapless':
        return { q: t('q.gapless', { country }), a: t(q.gapless ? 'a.gapless_yes' : 'a.gapless_no') };
      case 'retention':
        return { q: t('q.retention', { country }), a: t('a.retention', { years: q.years }) };
      case 'supply_date':
        return { q: t('q.supply_date', { country }), a: t(q.required ? 'a.supply_date_yes' : 'a.supply_date_no') };
      case 'home_currency':
        return { q: t('q.home_currency', { country, tax, currency: q.currency }), a: t(q.required ? 'a.home_currency_yes' : 'a.home_currency_no', { tax, currency: q.currency }) };
      case 'reverse_charge':
        return { q: t('q.reverse_charge', { country }), a: own(q.wording) };
      case 'customer_vat_id':
        return { q: t('q.customer_vat_id', { country }), a: t(q.required ? 'a.customer_vat_id_yes' : 'a.customer_vat_id_no') };
      case 'einvoicing':
        return { q: t('q.einvoicing', { country }), a: q.from ? t('a.einvoicing_from', { date: day(q.from) }) : t('a.einvoicing_none') };
    }
  };
  return quiz.map(one);
}

/** Questions only, for every live pack country with data for the topic: this goes into the page's HTML. */
export async function lessonCountryQuestions(slug: string, locale: string): Promise<LessonCountryQuestions[]> {
  const topic = LESSON_TOPICS[slug];
  if (!topic) return [];
  const out: LessonCountryQuestions[] = [];
  for (const code of sortCountries(livePackCountries(), locale)) {
    const qa = await texts(code, topic, locale);
    if (qa.length) out.push({ code, label: countryName(code, locale), questions: qa.map((x) => x.q) });
  }
  return out;
}

/** Server-only: the answers, for the teachers-only API route; null when the country is not live or has no exercise. */
export async function lessonCountryAnswers(slug: string, locale: string, code: string): Promise<string[] | null> {
  const topic = LESSON_TOPICS[slug];
  const cc = code.toUpperCase();
  if (!topic || !livePackCountries().includes(cc)) return null;
  const qa = await texts(cc, topic, locale);
  return qa.length ? qa.map((x) => x.a) : null;
}
