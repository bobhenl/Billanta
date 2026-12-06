import { describe, expect, it } from 'vitest';
import { plHealthContribution2026, SIMPLIFIED_REGIMES, simplifiedRegime, type RegimeValues } from '../simplified-regimes.js';

const run = (id: string, v: RegimeValues) => {
  const r = simplifiedRegime(id);
  if (!r) throw new Error(id);
  const res = r.compute({ ...r.defaults, ...v });
  return { ...res, line: (k: string) => res.lines.find((l) => l.key === k)?.amount };
};

describe('registry', () => {
  it('every regime cites an https source and a checked date, and its defaults compute', () => {
    for (const r of SIMPLIFIED_REGIMES) {
      expect(r.sources.length).toBeGreaterThan(0);
      for (const s of r.sources) expect(s.url).toMatch(/^https:\/\//);
      expect(r.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(r.compute(r.defaults).lines.some((l) => l.strong)).toBe(true);
    }
  });
});

describe('IT forfettario', () => {
  it('coefficient, contributions deducted, 15 % or 5 % for a start-up', () => {
    const r = run('it-forfettario', { revenue: 50000, activity: 'professional', contributions: 5000 });
    expect(r.line('grossIncome')).toBe(39000);
    expect(r.line('taxableIncome')).toBe(34000);
    expect(r.line('tax')).toBe(5100);
    expect(run('it-forfettario', { revenue: 50000, activity: 'professional', contributions: 5000, startup: true }).line('tax')).toBe(1700);
    expect(run('it-forfettario', { revenue: 50000, activity: 'construction', contributions: 0 }).line('grossIncome')).toBe(43000);
  });
  it('warns above €85,000 and €100,000', () => {
    expect(run('it-forfettario', { revenue: 85000 }).warnings).toEqual([]);
    expect(run('it-forfettario', { revenue: 90000 }).warnings).toEqual(['exitNextYear']);
    expect(run('it-forfettario', { revenue: 100001 }).warnings).toEqual(['exitNow']);
  });
});

describe('FR micro', () => {
  it('social share, versement libératoire or allowance with the €305 minimum', () => {
    const r = run('fr-micro', { revenue: 40000, activity: 'services' });
    expect(r.line('social')).toBe(8480);
    expect(r.line('allowance')).toBe(20000);
    expect(r.line('taxableIncome')).toBe(20000);
    const vl = run('fr-micro', { revenue: 40000, activity: 'liberal', liberatoire: true });
    expect(vl.line('social')).toBe(10240);
    expect(vl.line('liberatoire')).toBe(880);
    expect(vl.line('total')).toBe(11120);
    expect(run('fr-micro', { revenue: 400, activity: 'liberal' }).line('taxableIncome')).toBe(95);
    expect(run('fr-micro', { revenue: 200, activity: 'liberal' }).line('taxableIncome')).toBe(0);
  });
  it('threshold depends on the activity', () => {
    expect(run('fr-micro', { revenue: 100000, activity: 'sales' }).warnings).toEqual([]);
    expect(run('fr-micro', { revenue: 100000, activity: 'services' }).warnings).toEqual(['overThreshold']);
  });
});

describe('PT simplificado', () => {
  it('coefficient with the start-up cut, never for sales', () => {
    expect(run('pt-simplificado', { revenue: 40000, activity: 'professions' }).line('taxableIncome')).toBe(30000);
    expect(run('pt-simplificado', { revenue: 40000, activity: 'professions', start: 'first' }).line('taxableIncome')).toBe(15000);
    expect(run('pt-simplificado', { revenue: 40000, activity: 'services', start: 'second' }).line('taxableIncome')).toBe(10500);
    expect(run('pt-simplificado', { revenue: 40000, activity: 'sales', start: 'first' }).line('taxableIncome')).toBe(6000);
  });
});

describe('PL ryczałt', () => {
  it('health contribution bands of 2026', () => {
    expect(plHealthContribution2026(60000)).toBeCloseTo(5980.2, 2);
    expect(plHealthContribution2026(60001)).toBeCloseTo(9966.96, 2);
    expect(plHealthContribution2026(300001)).toBeCloseTo(17940.48, 2);
  });
  it('rate on revenue less social and half of health', () => {
    const r = run('pl-ryczalt', { revenue: 200000, rate: '12', social: 10000 });
    expect(r.line('health')).toBeCloseTo(9966.96, 2);
    expect(r.line('taxBase')).toBeCloseTo(185016.52, 2);
    expect(r.line('tax')).toBe(22202);
  });
  it('8.5 % up to PLN 100,000 of revenue, 12.5 % above', () => {
    const low = run('pl-ryczalt', { revenue: 80000, rate: '8.5', social: 0 });
    expect(low.line('tax')).toBe(Math.round((80000 - 9966.96 / 2) * 0.085));
    const high = run('pl-ryczalt', { revenue: 200000, rate: '8.5', social: 0 });
    expect(high.line('tax')).toBe(Math.round((200000 - 9966.96 / 2) * (0.085 * 0.5 + 0.125 * 0.5)));
  });
});

describe('HU KATA', () => {
  it('flat tax per month and 40 % above the pro-rated cap', () => {
    const full = run('hu-kata', { revenue: 20000000, months: 12 });
    expect(full.line('flat')).toBe(600000);
    expect(full.line('special')).toBe(800000);
    expect(full.line('total')).toBe(1400000);
    const part = run('hu-kata', { revenue: 10000000, months: 6 });
    expect(part.line('cap')).toBe(9000000);
    expect(part.line('special')).toBe(400000);
    expect(part.warnings).toEqual(['overCap']);
    expect(run('hu-kata', { revenue: 9000000, months: 6 }).warnings).toEqual([]);
  });
});

describe('RO micro', () => {
  it('1 % of revenue', () => {
    expect(run('ro-micro', { revenue: 250000 }).line('tax')).toBe(2500);
  });
});

describe('AT Basispauschalierung', () => {
  it('15 % or 6 % capped, other costs on top', () => {
    expect(run('at-basispauschalierung', { revenue: 100000, activity: 'general', goods: 10000, social: 5000 }).line('profit')).toBe(70000);
    expect(run('at-basispauschalierung', { revenue: 500000, activity: 'general' }).line('flat')).toBe(63000);
    expect(run('at-basispauschalierung', { revenue: 500000, activity: 'reduced' }).line('flat')).toBe(25200);
    expect(run('at-basispauschalierung', { revenue: 100000, activity: 'reduced' }).line('flat')).toBe(6000);
    expect(run('at-basispauschalierung', { revenue: 420001 }).warnings).toEqual(['overLimit']);
  });
});

describe('GB trading allowance', () => {
  it('picks the better of the allowance and actual expenses', () => {
    expect(run('gb-trading-allowance', { revenue: 900, expenses: 0 }).warnings).toEqual(['noReport']);
    const a = run('gb-trading-allowance', { revenue: 3000, expenses: 400 });
    expect(a.line('best')).toBe(2000);
    expect(a.warnings).toEqual(['useAllowance']);
    const e = run('gb-trading-allowance', { revenue: 3000, expenses: 1500 });
    expect(e.line('best')).toBe(1500);
    expect(e.warnings).toEqual(['useExpenses']);
  });
});
