import { notFound } from 'next/navigation';

/** Sends any path no route matches to `[locale]/not-found.tsx`, which has the locale and the site chrome. */
export default function CatchAll() {
  notFound();
}
