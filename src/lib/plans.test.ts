import { describe, expect, it } from 'vitest';
import { CC_PLANS, PLANS } from './site';
import { CC_LIMITS, PLAN_LIMITS, TIEOUT_FOR_PLAN, higherCcPlan } from '../../functions/lib/plans';

// One plan covers the payout audit and Tieout. The page, the Tieout tiers and the server limits must agree.
describe('one plan for both tools', () => {
  it('prices are $29, $59 and $99', () => {
    expect(PLANS.map((p) => [p.id, p.monthly])).toEqual([['free', 0], ['starter', 29], ['growth', 59], ['scale', 99]]);
  });

  it('page limits match server limits', () => {
    for (const p of PLANS) {
      expect(PLAN_LIMITS[p.id].maxRows).toBe(p.orders);
      expect(CC_LIMITS[TIEOUT_FOR_PLAN[p.id]].activeClients).toBe(p.clients);
    }
  });

  it('each Tieout tier has the same name and price as its plan', () => {
    for (const t of CC_PLANS) {
      const plan = PLANS.find((p) => p.id === t.plan)!;
      expect(TIEOUT_FOR_PLAN[plan.id]).toBe(t.id);
      expect([t.name, t.monthly]).toEqual([plan.name, plan.monthly]);
    }
  });

  it('keeps the higher Tieout tier', () => {
    expect(higherCcPlan('solo', 'firm')).toBe('firm');
    expect(higherCcPlan('pro', 'free')).toBe('pro');
  });

  it('every listed price is a whole dollar', () => {
    for (const p of PLANS) expect(Number.isInteger(p.monthly)).toBe(true);
  });
});
