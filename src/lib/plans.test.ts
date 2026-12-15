import { describe, expect, it } from 'vitest';
import { CC_PLANS, PLANS } from './site';
import { CC_LIMITS, OPEN_ACCESS, PLAN_LIMITS } from '../../functions/lib/plans';

// Payments are off. The app labels limits from site.ts; the server enforces functions/lib/plans.ts.
describe('limits with payments off', () => {
  it('every account gets the free limits', () => {
    expect(OPEN_ACCESS).toEqual({ payments: 'free', closechase: 'free' });
  });

  it('app labels match the limits the server enforces', () => {
    for (const p of PLANS) expect(p.orders).toBe(PLAN_LIMITS[p.id].maxRows);
    for (const p of CC_PLANS) expect(p.clients).toBe(CC_LIMITS[p.id].activeClients);
  });

  it('no plan carries a price', () => {
    for (const p of [...PLANS, ...CC_PLANS]) expect(p).not.toHaveProperty('monthly');
  });
});
