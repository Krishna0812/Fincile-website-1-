import { describe, expect, it } from 'vitest';
import { CC_PLANS, COMPETITORS, PLANS } from './site';

// The pricing rule: every paid plan is the cheapest competitor at the same order volume x 0.8,
// rounded down to a whole dollar, so it is always at least 20% below.
describe('pricing rule', () => {
  for (const row of COMPETITORS.rows) {
    it(`${row.plan} is at least 20% below the cheapest competitor, in whole dollars`, () => {
      const plan = PLANS.find((p) => p.id === row.plan)!;
      const cheapest = Math.min(row.a2x, row.synder, row.linkMyBooks);
      expect(plan.monthly).toBe(Math.floor(cheapest * 0.8));
      expect(plan.monthly).toBeLessThanOrEqual(cheapest * 0.8);
      expect(plan.orders).toBe(row.orders);
    });
  }

  it('every listed price is a whole dollar', () => {
    for (const p of [...PLANS, ...CC_PLANS]) expect(Number.isInteger(p.monthly)).toBe(true);
  });
});
