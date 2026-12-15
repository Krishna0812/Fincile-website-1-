/**
 * Billing page states: loading, error with retry, empty invoices, each plan state,
 * members without access, the return from checkout, and the app-wide past-due banner.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { BillingPage, type Billing } from '@/pages/web/Account';
import { AppShell } from '@/pages/web/AppShell';
import type { WebUser } from '@/lib/webApi';

const day = 86_400_000;
const user: WebUser = { id: 'u1', email: 'pat@example.com', name: 'Pat', role: 'user', plan: 'growth', plan_status: '' };
const me = { user, entitlements: { payments: 'growth', closechase: 'pro' }, features: { closechase: true } };
const billing = (over: Partial<Billing> = {}): Billing => ({
  summary: { state: 'active', plan: 'growth', date: new Date(Date.now() + 20 * day).toISOString() },
  entitlements: { payments: 'growth', closechase: 'pro' },
  subscriptions: [{ product: 'payments', plan: 'growth', status: 'active', cancel_at_period_end: 0, grace_until: null, updated_at: '', has_customer: 1 }],
  payments: [{ id: 'pay_1', product: 'payments', kind: 'payment', status: 'succeeded', amount_cents: 5900, currency: 'USD', created_at: '2026-12-01T00:00:00Z' }],
  features: { closechase: true },
  ...over,
});

type Reply = { status?: number; body: unknown } | (() => { status?: number; body: unknown });
function mockApi(routes: Record<string, Reply>) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? 'GET'} ${url}`);
    const key = Object.keys(routes).find((k) => String(url).startsWith(k));
    if (!key) return new Response('{}', { status: 404 });
    const r = typeof routes[key] === 'function' ? (routes[key] as () => { status?: number; body: unknown })() : (routes[key] as { status?: number; body: unknown });
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  }));
  return calls;
}
const show = (path = '/app/billing') => render(
  <MemoryRouter initialEntries={[path]}><Routes><Route path="/app/billing" element={<BillingPage />} /></Routes></MemoryRouter>,
);
afterEach(() => vi.unstubAllGlobals());

describe('billing page', () => {
  it('shows a loading skeleton first', async () => {
    mockApi({ '/api/auth/me': { body: me }, '/api/billing': { body: billing() } });
    show();
    expect(screen.getByLabelText('Loading billing')).toHaveAttribute('aria-busy', 'true');
    await screen.findByText('Your plan: Growth');
  });

  it('default: active plan, renewal date, plan comparison and a downloadable invoice', async () => {
    mockApi({ '/api/auth/me': { body: me }, '/api/billing': { body: billing() } });
    show();
    expect(await screen.findByText(/Your plan renews on/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Growth is your current plan' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Upgrade: Scale' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Downgrade: Starter' })).toBeEnabled();
    expect(screen.getByRole('link', { name: /Download PDF/ })).toHaveAttribute('href', '/api/billing/invoice?id=pay_1');
  });

  it('empty: no invoices yet, free plan offers trials', async () => {
    mockApi({ '/api/auth/me': { body: me }, '/api/billing': { body: billing({ summary: { state: 'free', plan: 'free', date: null }, subscriptions: [], payments: [] }) } });
    show();
    expect(await screen.findByText(/No invoices yet/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start 14-day trial: Starter' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Cancel plan' })).toBeNull();
  });

  it('error: says what went wrong and retries', async () => {
    let fail = true;
    mockApi({ '/api/auth/me': { body: me }, '/api/billing': () => (fail ? { status: 500, body: { error: 'Billing is unavailable right now.' } } : { body: billing() }) });
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent('Billing is unavailable right now.');
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Your plan: Growth')).toBeInTheDocument();
  });

  it('trial: shows when the trial ends', async () => {
    mockApi({ '/api/auth/me': { body: me }, '/api/billing': { body: billing({ summary: { state: 'trialing', plan: 'growth', date: '2026-12-29T00:00:00Z' } }) } });
    show();
    expect(await screen.findByText(/Your free trial ends on December 29, 2026/)).toBeInTheDocument();
    expect(screen.getByText('Free trial')).toBeInTheDocument();
  });

  it('past due: alert and a primary Update card button', async () => {
    mockApi({ '/api/auth/me': { body: me }, '/api/billing': { body: billing({ summary: { state: 'past_due', plan: 'growth', date: '2026-12-22T00:00:00Z' } }) } });
    show();
    expect(await screen.findByText(/Your last payment failed/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Update card' })).toHaveClass('btn-primary');
  });

  it('cancelled: says the plan ended and offers trials again', async () => {
    mockApi({ '/api/auth/me': { body: me }, '/api/billing': { body: billing({
      summary: { state: 'cancelled', plan: 'free', date: null },
      subscriptions: [{ product: 'payments', plan: 'growth', status: 'cancelled', cancel_at_period_end: 0, grace_until: null, updated_at: '', has_customer: 1 }],
    }) } });
    show();
    expect(await screen.findByText(/Your paid plan has ended/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start 14-day trial: Growth' })).toBeEnabled();
  });

  it('members are told who can change billing', async () => {
    mockApi({ '/api/auth/me': { body: me }, '/api/billing': { status: 403, body: { error: 'Only the account owner or an admin can see billing' } } });
    show();
    expect(await screen.findByText(/Only the account owner or an admin/)).toBeInTheDocument();
  });

  it('back from checkout: reads the new subscription, then shows the plan at once', async () => {
    let ready = false;
    const calls = mockApi({
      '/api/auth/me': { body: me },
      '/api/billing/sync': () => { ready = true; return { body: { ok: true } }; },
      '/api/billing': () => ({ body: ready ? billing({ summary: { state: 'trialing', plan: 'growth', date: '2026-12-29T00:00:00Z' } }) : billing({ summary: { state: 'free', plan: 'free', date: null } }) }),
    });
    show('/app/billing?billing=return&subscription_id=sub_abc123&status=active');
    expect(screen.getByText(/Confirming your payment/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('You are on Growth. Your free trial ends on December 29, 2026'));
    expect(calls).toContain('POST /api/billing/sync?subscription_id=sub_abc123');
  });
});

describe('past-due banner on app pages', () => {
  const page = (billing: WebUser['billing'], path = '/app') => render(<MemoryRouter initialEntries={[path]}><AppShell user={{ ...user, billing }}>x</AppShell></MemoryRouter>);
  it('owners get a link to fix payment', () => {
    page({ state: 'past_due', plan: 'growth', date: '2026-12-22T00:00:00Z', canManage: true });
    expect(screen.getByRole('link', { name: 'Fix payment' })).toHaveAttribute('href', '/app/billing');
  });
  it('members are told to ask the owner', () => {
    page({ state: 'past_due', plan: 'growth', date: null, canManage: false });
    expect(screen.getByRole('alert')).toHaveTextContent('Ask your account owner');
  });
  it('nothing shows for active, trial or free', () => {
    for (const state of ['active', 'trialing', 'free'] as const) {
      const { unmount } = page({ state, plan: 'growth', date: null, canManage: true });
      expect(screen.queryByRole('alert')).toBeNull();
      unmount();
    }
  });
});

describe('billing page accessibility (axe, WCAG 2.1 AA rules that work without a real browser)', () => {
  const cases: [string, Partial<Billing>][] = [
    ['active', {}],
    ['past due', { summary: { state: 'past_due', plan: 'growth', date: '2026-12-22T00:00:00Z' } }],
    ['free and empty', { summary: { state: 'free', plan: 'free', date: null }, subscriptions: [], payments: [] }],
  ];
  for (const [name, over] of cases) {
    it(`${name}: no violations`, async () => {
      mockApi({ '/api/auth/me': { body: me }, '/api/billing': { body: billing(over) } });
      const { container } = show();
      await screen.findByText(/Your plan:/);
      const axe = (await import('axe-core')).default;
      // Colour contrast needs real rendering; `npm run contrast` checks every colour pair instead.
      const r = await axe.run(container, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] }, rules: { 'color-contrast': { enabled: false } } });
      expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
    });
  }
});
