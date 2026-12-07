// Lets `node --test` run the frontend's TypeScript tests without a test
// framework (Node >= 22.18 strips the types itself): resolves the `@/` alias
// from tsconfig.json and extensionless imports to the .ts/.tsx file.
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
`;

register(`data:text/javascript,${encodeURIComponent(hooks)}`, import.meta.url);
