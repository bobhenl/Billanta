// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { anchorFor, curlExample, fieldsOf, groupOperations, inlineParts, isOpenApiDoc, type OpenApiDoc, textBlocks, typeLabel } from './openapi-reference';

const doc: OpenApiDoc = {
  openapi: '3.0.0',
  info: { title: 'Billanta API', version: '1' },
  tags: [
    { name: 'invoices', description: 'Invoices' },
    { name: 'unused' }
  ],
  paths: {
    '/api/v1/invoices': {
      get: { operationId: 'invoices_list', tags: ['invoices'], summary: 'List', 'x-billanta-scope': 'read', responses: { '200': { description: 'OK' }, '401': { $ref: '#/components/responses/Unauthorized' } } },
      post: {
        operationId: 'invoices_create',
        tags: ['invoices'],
        parameters: [{ name: 'idempotency-key', in: 'header', schema: { type: 'string' } }],
        requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/CreateInvoiceDto' } } } },
        responses: { '201': { description: 'Created' } }
      }
    },
    '/api/v1/invoices/{id}/mark-paid': { post: { tags: ['time-tracking'], 'x-billanta-scope': 'write', responses: {} } }
  },
  components: {
    responses: { Unauthorized: { description: 'Missing or invalid token' } },
    schemas: {
      CreateInvoiceDto: {
        type: 'object',
        required: ['line_items', 'currency'],
        properties: {
          currency: { type: 'string', enum: ['CZK', 'EUR'] },
          due_date: { type: 'string', format: 'date', nullable: true },
          line_items: { type: 'array', maxItems: 200, items: { $ref: '#/components/schemas/Line' } }
        }
      },
      Line: { type: 'object', required: ['unit_price'], properties: { unit_price: { type: 'number' }, note: { type: 'string' } } }
    }
  }
};

const at = <T,>(xs: readonly T[], i: number): T => {
  const x = xs[i];
  assert.ok(x, `no item ${i}`);
  return x;
};
const groups = () => groupOperations(doc, 'https://api.example');

describe('API reference from the OpenAPI document', () => {
  it('accepts only something shaped like an OpenAPI document', () => {
    assert.equal(isOpenApiDoc(doc), true);
    assert.equal(isOpenApiDoc({ error: 'x' }), false);
    assert.equal(isOpenApiDoc(null), false);
  });

  it('groups operations by tag in declared order and drops empty tags', () => {
    const groups = groupOperations(doc, 'https://api.example');
    assert.deepEqual(
      groups.map((g) => [g.name, g.operations.map((o) => o.id)]),
      [
        ['invoices', ['invoices_list', 'invoices_create']],
        ['time-tracking', ['post /api/v1/invoices/{id}/mark-paid']]
      ]
    );
  });

  it('reads the scope from x-billanta-scope and falls back on the method', () => {
    assert.deepEqual(at(groups(), 0).operations.map((o) => o.scope), ['read', 'write']);
  });

  it('resolves a referenced response description', () => {
    assert.deepEqual(at(at(groups(), 0).operations, 0).responses, [
      { status: '200', description: 'OK' },
      { status: '401', description: 'Missing or invalid token' }
    ]);
  });

  it('lists body fields with types, required flags, notes and nested items', () => {
    const fields = fieldsOf(doc, { $ref: '#/components/schemas/CreateInvoiceDto' });
    assert.deepEqual(
      fields.map((f) => [f.name, f.type, f.required, f.notes]),
      [
        ['currency', 'string', true, ['one of: "CZK", "EUR"']],
        ['due_date', 'string (date) | null', false, []],
        ['line_items', 'array of object', true, ['up to 200 items']]
      ]
    );
    assert.deepEqual(at(fields, 2).children.map((c) => [c.name, c.required]), [
      ['unit_price', true],
      ['note', false]
    ]);
  });

  it('builds a curl example with only the required fields and placeholders for path params', () => {
    const invoices = at(groups(), 0).operations;
    const other = at(groups(), 1).operations;
    const create = at(invoices, 1).curl;
    assert.match(create, /^curl -X POST "https:\/\/api\.example\/api\/v1\/invoices"/);
    assert.match(create, /"currency": "CZK"/);
    assert.match(create, /"unit_price": 1/);
    assert.doesNotMatch(create, /due_date|note/);
    assert.match(at(other, 0).curl, /\/invoices\/<id>\/mark-paid"/);
    assert.doesNotMatch(at(invoices, 0).curl, /-X|Content-Type/);
  });

  it('escapes single quotes in the shell body', () => {
    assert.match(curlExample('https://a', 'post', '/x', { name: "O'Neil" }), /O'\\''Neil/);
  });

  it('makes stable anchors', () => {
    assert.equal(anchorFor('post', '/api/v1/invoices/{id}/mark-paid'), 'post-invoices-id-mark-paid');
  });

  it('labels union and array types', () => {
    assert.equal(typeLabel(doc, { oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] }), 'string | array of string');
  });

  it('splits markdown-ish text into headings, items and inline code', () => {
    assert.deepEqual(textBlocks('## Limits\n\n- **Start**: 1,000\nPlain'), [
      { kind: 'heading', text: 'Limits' },
      { kind: 'item', text: '**Start**: 1,000' },
      { kind: 'paragraph', text: 'Plain' }
    ]);
    assert.deepEqual(inlineParts('Send `Authorization` now'), [
      { code: false, text: 'Send ' },
      { code: true, text: 'Authorization' },
      { code: false, text: ' now' }
    ]);
  });
});
