import { buildLlmsFullTxt } from '@/lib/llms';

/** The long llms.txt: feature details, the plan table and the FAQs in every language (lib/llms.ts). */
// The open countries are runtime config (see llms.txt/route.ts).
export const revalidate = 3600;

export function GET() {
  return new Response(buildLlmsFullTxt(), { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
