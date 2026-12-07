import { buildLlmsTxt } from '@/lib/llms';

/**
 * llms.txt (https://llmstxt.org): a short plain-text map of the public site
 * for language-model readers, built in lib/llms.ts from the site's own
 * registries and messages.
 */
// Not force-static: the open countries (EXTRA_COUNTRIES) are runtime config,
// and the image is built without them, so the text is rebuilt at runtime hourly.
export const revalidate = 3600;

export function GET() {
  return new Response(buildLlmsTxt(), { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
