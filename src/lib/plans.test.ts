import { describe, expect, it } from 'vitest';
import { COMPETITORS, PLANS } from './site';

// The pricing rule: every paid plan is exactly 20% below the cheapest competitor at the same order volume.
describe('pricing rule', () => {
  for (const row of COMPETITORS.rows) {
    it(`${row.plan} is 20% below the cheapest competitor`, () => {
      const plan = PLANS.find((p) => p.id === row.plan)!;
      const cheapest = Math.min(row.a2x, row.synder, row.linkMyBooks);
      expect(plan.monthly).toBeCloseTo(cheapest * 0.8, 2);
      expect(plan.orders).toBe(row.orders);
    });
  }
});
