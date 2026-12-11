/**
 * The FAQ of an invoice template or payment reminder page, built from the
 * same texts the page shows (when to use it, the details, the pitfalls), so
 * each page answers for its own document instead of sharing one block.
 */
export type GuideTexts = { when: string[]; fields: { name: string }[]; pitfalls: string[] };
export type GuideQuestions = { when: string; fields: string; mistakes: string };

/** A field name for the middle of a sentence: "A note that …" becomes "a note that …", "DIČ dodavatele" stays. */
export function lowerFirst(name: string, locale: string): string {
  const word = name.split(/\s/, 1)[0] ?? '';
  if (word.length > 1 && word === word.toLocaleUpperCase(locale)) return name;
  return name.charAt(0).toLocaleLowerCase(locale) + name.slice(1);
}

export function guideFaq(
  questions: GuideQuestions,
  texts: GuideTexts,
  fieldsAnswer: (list: string) => string,
  locale: string
): { q: string; a: string }[] {
  const list = texts.fields.map((f) => lowerFirst(f.name, locale)).join('; ');
  return [
    { q: questions.when, a: texts.when.join(' ') },
    { q: questions.fields, a: fieldsAnswer(list) },
    { q: questions.mistakes, a: texts.pitfalls.join(' ') }
  ];
}
