// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DAY_MS,
  createSaveGate,
  dashboardDraftKey,
  dashboardDraftPolicy,
  draftExpired,
  hasTypedText,
  readDraft,
  removeDrafts,
  tenantDraftPrefix,
  toolDraftKey,
  writeDraft,
  type DraftStore
} from './persisted-draft';

function fakeStore(initial: Record<string, string> = {}): DraftStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    get length() {
      return data.size;
    },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k)
  };
}

const NOW = Date.UTC(2026, 11, 12, 12);
const scope = { tenantId: 't1', userId: 'u1', confidential: false };
type Form = { name: string; amount: number };
const typed = (f: Form) => f.name.trim() !== '';

describe('draft keys', () => {
  it('scopes a dashboard draft by company, member, form and record', () => {
    assert.equal(dashboardDraftKey(scope, 'invoice', null), 'billanta.draft.t1.u1.invoice.new');
    assert.equal(dashboardDraftKey(scope, 'invoice', 'abc'), 'billanta.draft.t1.u1.invoice.abc');
    assert.notEqual(dashboardDraftKey({ ...scope, userId: 'u2' }, 'invoice'), dashboardDraftKey(scope, 'invoice'));
    assert.ok(dashboardDraftKey(scope, 'contact')!.startsWith(tenantDraftPrefix('t1')));
  });

  it('has no key without a company or a member', () => {
    assert.equal(dashboardDraftKey({ ...scope, tenantId: null }, 'invoice'), null);
    assert.equal(dashboardDraftKey({ ...scope, userId: null }, 'invoice'), null);
  });

  it('keeps tool drafts under the same prefix, outside any company', () => {
    assert.equal(toolDraftKey('vat'), 'billanta.draft.tool.vat');
  });
});

describe('confidential mode', () => {
  it('keeps drafts only for a company known not to encrypt', () => {
    assert.equal(dashboardDraftPolicy(scope), 'keep');
    assert.equal(dashboardDraftPolicy({ ...scope, confidential: null }), 'skip');
    assert.equal(dashboardDraftPolicy({ ...scope, userId: null }), 'skip');
  });

  it('removes the drafts of an encrypting company, and only its own', () => {
    assert.equal(dashboardDraftPolicy({ ...scope, confidential: true }), 'purge');
    const store = fakeStore({
      'billanta.draft.t1.u1.invoice.new': '{}',
      'billanta.draft.t1.u2.contact.new': '{}',
      'billanta.draft.t2.u1.invoice.new': '{}',
      'invoiceForm.preview': '1'
    });
    removeDrafts(store, tenantDraftPrefix('t1'));
    assert.deepEqual([...store.data.keys()], ['billanta.draft.t2.u1.invoice.new', 'invoiceForm.preview']);
  });

  it('wipes every draft on sign-out and leaves other keys', () => {
    const store = fakeStore({ 'billanta.draft.t1.u1.invoice.new': '{}', 'billanta.draft.tool.vat': '{}', 'invoiceForm.preview': '1' });
    removeDrafts(store);
    assert.deepEqual([...store.data.keys()], ['invoiceForm.preview']);
  });
});

describe('expiry', () => {
  it('expires at the max age, not before', () => {
    assert.equal(draftExpired(NOW - 3 * DAY_MS + 1, NOW, 3 * DAY_MS), false);
    assert.equal(draftExpired(NOW - 3 * DAY_MS, NOW, 3 * DAY_MS), true);
  });

  it('treats a draft from the future as expired (a wrong clock)', () => {
    assert.equal(draftExpired(NOW + DAY_MS, NOW, 3 * DAY_MS), true);
  });

  it('returns a fresh draft and removes an old one from storage', () => {
    const store = fakeStore();
    writeDraft(store, 'k', { name: 'Acme', amount: 5 }, typed, NOW - 2 * DAY_MS);
    assert.deepEqual(readDraft(store, 'k', 3 * DAY_MS, typed, NOW), { name: 'Acme', amount: 5 });
    assert.equal(readDraft(store, 'k', 3 * DAY_MS, typed, NOW + 2 * DAY_MS), null);
    assert.equal(store.data.has('k'), false);
  });
});

describe('content', () => {
  it('removes the draft once the form is emptied', () => {
    const store = fakeStore();
    writeDraft(store, 'k', { name: 'Acme', amount: 0 }, typed, NOW);
    assert.ok(store.data.has('k'));
    writeDraft(store, 'k', { name: '  ', amount: 9 }, typed, NOW);
    assert.equal(store.data.has('k'), false);
  });

  it('does not bring back a stored draft without content, nor a broken one', () => {
    const store = fakeStore({ empty: JSON.stringify({ savedAt: NOW, data: { name: '', amount: 1 } }), broken: '{not json' });
    assert.equal(readDraft(store, 'empty', DAY_MS, typed, NOW), null);
    assert.equal(readDraft(store, 'broken', DAY_MS, typed, NOW), null);
    assert.equal(store.data.size, 0);
  });

  it('counts typed text, not numbers or flags', () => {
    assert.equal(hasTypedText({ a: '', b: [{ c: ' ' }], n: 5, f: true }), false);
    assert.equal(hasTypedText({ a: '', b: [{ c: 'x' }] }), true);
  });

  it('survives blocked storage', () => {
    const blocked: DraftStore = {
      length: 0,
      key: () => null,
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      }
    };
    assert.doesNotThrow(() => writeDraft(blocked, 'k', { name: 'x', amount: 1 }, typed));
    assert.equal(readDraft(blocked, 'k', DAY_MS, typed), null);
  });
});

describe('save gate', () => {
  it('skips the first render (the form before the restore)', () => {
    const gate = createSaveGate();
    assert.equal(gate('empty'), false);
  });

  it('skips the same initial snapshot again (dev double effects), then saves every change', () => {
    const gate = createSaveGate();
    gate('empty');
    assert.equal(gate('empty'), false);
    assert.equal(gate('restored'), true);
    assert.equal(gate('typed'), true);
    // Emptied by hand: saved, so the draft is removed.
    assert.equal(gate('empty'), true);
  });
});
