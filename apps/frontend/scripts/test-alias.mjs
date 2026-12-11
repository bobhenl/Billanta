// Lets `node --test` run the frontend's TypeScript tests without a test
// framework (Node >= 22.18 strips the types itself): resolves the `@/` alias
// from tsconfig.json and extensionless imports to the .ts/.tsx file, and
// loads JSON imports (the message catalogs) without an import attribute.
import { register } from 'node:module';

const root = new URL('../', import.meta.url).href;

const hooks = `
const root = ${JSON.stringify(root)};
export async function resolve(specifier, context, next) {
  const base = specifier.startsWith('@/') ? root + specifier.slice(2) : specifier;
  if (base.startsWith('.') || base.startsWith('file:')) {
    for (const ext of ['', '.ts', '.tsx', '/index.ts']) {
      try {
        return await next(base + ext, context);
      } catch {}
    }
  }
  return next(base, context);
}
export async function load(url, context, next) {
  if (url.endsWith('.json')) return next(url, { ...context, importAttributes: { ...context.importAttributes, type: 'json' } });
  return next(url, context);
}
`;

register(`data:text/javascript,${encodeURIComponent(hooks)}`, import.meta.url);
