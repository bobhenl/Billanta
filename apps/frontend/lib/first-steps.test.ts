// Run with `pnpm --filter @faktur/frontend test` (node --test, scripts/test-alias.mjs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { firstSteps, type FirstStepsInput } from '@/lib/first-steps';

const NOW = new Date('2026-12-09T12:00:00Z');

function input(over: Partial<FirstStepsInput> = {}, tenant: Partial<FirstStepsInput['tenant']> = {}): FirstStepsInput {
  return {
    tenant: {
      legalName: 'Jan Novák',
      ico: '12345678',
      addressStreet: 'Dlouhá 1',
      addressCity: 'Praha',
      bankAccountNumber: null,
      bankAccountIban: null,
      hasLogo: false,
      createdAt: '2026-12-01T10:00:00Z',
      ...tenant
    },
    country: 'CZ',
    usage: { documents: { invoices: 0, proformas: 0 }, contactCount: 0 },
    can: { company: true, contacts: true, invoices: true },
    show: true,
    now: NOW,
    ...over
  };
}

const done = (steps: ReturnType<typeof firstSteps>) => Object.fromEntries((steps ?? []).map((s) => [s.id, s.done]));

describe('firstSteps', () => {
  it('ticks each step from its own data', () => {
    assert.deepEqual(done(firstSteps(input())), { company: true, bank: false, logo: false, contact: false, invoice: false });
    const later = firstSteps(input({ usage: { documents: { invoices: 0, proformas: 1 }, contactCount: 2 } }, { bankAccountIban: 'CZ65 0800' }));
    assert.deepEqual(done(later), { company: true, bank: true, logo: false, contact: true, invoice: true });
  });

  it('wants the IČO in CZ / SK only', () => {
    assert.equal(done(firstSteps(input({}, { ico: null }))).company, false);
    assert.equal(done(firstSteps(input({ country: 'DE' }, { ico: null }))).company, true);
    assert.equal(done(firstSteps(input({}, { addressCity: ' ' }))).company, false);
  });

  it('promises the payment QR only where the country prints one', () => {
    const bankHint = (country: string) => firstSteps(input({ country }))?.find((s) => s.id === 'bank')?.hint;
    assert.equal(bankHint('CZ'), undefined);
    assert.equal(bankHint('IE'), undefined);
    assert.equal(bankHint('JP'), 'hintNoQr');
    assert.equal(bankHint('US'), 'hintNoQr');
  });

  it('hides itself when all is done, when hidden, and in the demo', () => {
    const all = input({ usage: { documents: { invoices: 1, proformas: 0 }, contactCount: 1 } }, { bankAccountNumber: '123', hasLogo: true });
    assert.equal(firstSteps(all), null);
    assert.equal(firstSteps(input({ show: false })), null);
    assert.equal(firstSteps(input({}, { isDemo: true })), null);
  });

  it('leaves established companies alone, but not ones that never invoiced', () => {
    const old = { createdAt: '2025-01-01T00:00:00Z' };
    assert.equal(firstSteps(input({ usage: { documents: { invoices: 5, proformas: 0 }, contactCount: 3 } }, old)), null);
    assert.notEqual(firstSteps(input({}, old)), null);
  });

  it('leaves out steps the role cannot do', () => {
    const steps = firstSteps(input({ can: { company: false, contacts: true, invoices: true } }));
    assert.deepEqual(steps?.map((s) => s.id), ['contact', 'invoice']);
    assert.equal(firstSteps(input({ can: { company: false, contacts: false, invoices: true } })), null);
    assert.equal(firstSteps(input({ can: { company: false, contacts: false, invoices: false } })), null);
  });
});
