// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { authorizationServerMetadata, protectedResourceMetadata } from './mcp-oauth';

const ORIGIN = 'https://app.example.test';
const backend = (file: string) => readFileSync(new URL(`../../backend/src/${file}`, import.meta.url), 'utf8');

describe('MCP OAuth metadata', () => {
  it('names the MCP endpoint as the resource and this site as its authorization server', () => {
    const meta = protectedResourceMetadata(ORIGIN);
    assert.equal(meta.resource, `${ORIGIN}/api/v1/mcp`);
    assert.deepEqual(meta.authorization_servers, [ORIGIN]);
  });

  it('offers S256 PKCE only and the code flow with refresh', () => {
    const meta = authorizationServerMetadata(ORIGIN);
    assert.deepEqual(meta.code_challenge_methods_supported, ['S256']);
    assert.deepEqual(meta.response_types_supported, ['code']);
    assert.deepEqual(meta.grant_types_supported, ['authorization_code', 'refresh_token']);
    assert.equal(meta.issuer, ORIGIN);
  });

  it('points at endpoints the backend and the app really serve', () => {
    const meta = authorizationServerMetadata(ORIGIN);
    const controller = backend('oauth/oauth.controller.ts');
    assert.match(controller, /@Controller\("v1\/oauth"\)/);
    for (const [url, route] of [
      [meta.token_endpoint, 'token'],
      [meta.registration_endpoint, 'register'],
      [meta.revocation_endpoint, 'revoke']
    ] as const) {
      assert.equal(url, `${ORIGIN}/api/v1/oauth/${route}`);
      assert.match(controller, new RegExp(`@Post\\("${route}"\\)`));
    }
    assert.equal(meta.authorization_endpoint, `${ORIGIN}/oauth/authorize`);
    readFileSync(new URL('../app/[locale]/(auth)/oauth/authorize/page.tsx', import.meta.url));
  });

  it('matches the path the backend 401 challenge points to', () => {
    assert.match(backend('mcp/mcp-auth.ts'), /\/\.well-known\/oauth-protected-resource\/api\/v1\/mcp/);
    readFileSync(new URL('../app/.well-known/oauth-protected-resource/[[...path]]/route.ts', import.meta.url));
    readFileSync(new URL('../app/.well-known/oauth-authorization-server/route.ts', import.meta.url));
  });
});
