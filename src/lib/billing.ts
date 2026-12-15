// Plain-words billing status, shared by the billing page and the app-wide banner.
import type { BillingState, BillingSummary } from './webApi';
import { PLANS } from './site';

export const planName = (id: string) => PLANS.find((p) => p.id === id)?.name ?? id;

export const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' }) : '';

export const STATE_LABEL: Record<BillingState, string> = {
  free: 'Free',
  trialing: 'Free trial',
  active: 'Active',
  cancelling: 'Ending',
  past_due: 'Payment failed',
  cancelled: 'Ended',
};

/** One sentence on where the plan stands. */
export function statusLine(s: BillingSummary): string {
  const d = fmtDate(s.date);
  switch (s.state) {
    case 'trialing': return d ? `Your free trial ends on ${d}. Your card is charged then, unless you cancel first.` : 'You are on a free trial.';
    case 'active': return d ? `Your plan renews on ${d}.` : 'Your plan is active.';
    case 'cancelling': return d ? `Your plan ends on ${d}. You keep paid features until then.` : 'Your plan is ending.';
    case 'past_due': return d ? `Your last payment failed. Update your card by ${d} to keep paid features.` : 'Your last payment failed. Update your card to keep paid features.';
    case 'cancelled': return 'Your paid plan has ended. You are on the Free plan now.';
    default: return 'You are on the Free plan.';
  }
}
