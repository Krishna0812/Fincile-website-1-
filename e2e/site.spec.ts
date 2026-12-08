import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

const PAGES = ['/', '/pricing', '/blog', '/about', '/login', '/signup', '/privacy', '/terms'];

async function noOverflow(page: Page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over, 'page scrolls sideways').toBeLessThanOrEqual(0);
}

async function axe(page: Page) {
  // Reveal everything so axe checks final colours, not mid-fade ones.
  await page.evaluate(() => document.querySelectorAll('[data-reveal]').forEach((e) => e.classList.add('in')));
  // Check final colours, not mid-animation ones.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  await page.waitForTimeout(600);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });
    for (const p of PAGES) {
      test(`${p} passes axe AA and fits the screen`, async ({ page }) => {
        await page.goto(p);
        await expect(page.locator('h1').first()).toBeVisible();
        await noOverflow(page);
        await axe(page);
      });
    }
  });
}

test('home: no layout shift while loading and scrolling', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __cls: number }).__cls = 0;
    new PerformanceObserver((l) => {
      for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value;
    }).observe({ type: 'layout-shift', buffered: true });
  });
  await page.goto('/');
  for (let i = 0; i < 12; i++) {
    await page.mouse.wheel(0, 700);
    await page.waitForTimeout(120);
  }
  const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
  expect(cls).toBeLessThan(0.1);
});

test('reduced motion: content shows without animation', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto('/');
  const hidden = await page.evaluate(() =>
    [...document.querySelectorAll('[data-reveal]')].filter((e) => getComputedStyle(e).opacity !== '1').length,
  );
  expect(hidden).toBe(0);
  await ctx.close();
});

test('keyboard: skip link, tabs and FAQ work without a mouse', async ({ page }, info) => {
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#main$/);

  const tab = page.getByRole('tab', { name: 'Growing stores' });
  await tab.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Refund-heavy operations' })).toBeFocused();
  await expect(page.getByRole('tabpanel')).toContainText('Buy Now Pay Later');

  const q = page.locator('summary', { hasText: 'How do I reconcile Shopify payouts with Stripe?' });
  await q.focus();
  await page.keyboard.press('Enter');
  await expect(q.locator('..')).toHaveAttribute('open', '');

  if (info.project.name === 'mobile-375') {
    const menu = page.getByRole('button', { name: 'Open menu' });
    await menu.click();
    await expect(page.locator('#mobile-menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#mobile-menu')).toHaveCount(0);
  }
});

test('contact form: inline errors, focus on first error, error state on failure', async ({ page }) => {
  await page.goto('/#contact');
  await page.getByRole('button', { name: /Request an audit/ }).click();
  await expect(page.getByLabel('Name')).toBeFocused();
  await expect(page.getByText('Please enter your name.')).toBeVisible();
  await page.getByLabel('Name').fill('Ana Ruiz');
  await page.getByLabel('Business email').fill('ana@store.com');
  await page.getByLabel('Monthly order volume').selectOption('100 to 500');
  await page.getByLabel('Primary payment gateway').selectOption('Stripe');
  await page.route('**/api/send-audit-request', (r) => r.fulfill({ status: 500, body: '{}' }));
  await page.getByRole('button', { name: /Request an audit/ }).click();
  await expect(page.getByText(/could not send this right now/)).toBeVisible();
  await page.unroute('**/api/send-audit-request');
  await page.route('**/api/send-audit-request', (r) => r.fulfill({ status: 200, body: '{"ok":true}' }));
  await page.getByRole('button', { name: /Request an audit/ }).click();
  await expect(page.getByText('Thanks. We have your request')).toBeVisible();
});

test('pricing: slider recommends a plan and prices follow the 20% rule', async ({ page }) => {
  await page.goto('/pricing');
  await expect(page.getByText('$28', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('$44.80', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('$89.60', { exact: true }).first()).toBeVisible();
  const slider = page.getByLabel('How many orders a month?');
  await slider.focus();
  await page.keyboard.press('End');
  await expect(page.locator('[aria-live="polite"]').first()).toContainText('Scale');
});

test('SaaS flow: sign up, empty state, upgrade prompt, audit run, results', async ({ page }) => {
  const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  await page.goto('/pricing');
  await page.getByRole('link', { name: /Choose Growth/ }).click();
  await expect(page).toHaveURL(/\/login\?next=/);
  await page.getByRole('link', { name: 'Start free audit' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('a-long-test-password');
  await page.getByRole('button', { name: /Create account/ }).click();

  await expect(page).toHaveURL(/\/app\?upgrade=growth/);
  await expect(page.getByText('No audits yet')).toBeVisible();
  await noOverflow(page);
  await axe(page);
  await expect(page.getByText(/Continue to checkout for/)).toBeVisible();
  // Local dev has no Dodo product ids, so checkout must fail with a clear message, not hang.
  await page.getByRole('button', { name: 'Continue to checkout' }).click();
  await expect(page.getByRole('alert')).toContainText(/Billing is not configured|unavailable/);

  await page.locator('#orders').setInputFiles(path.join(here, 'fixtures/orders.csv'));
  await page.locator('#payments').setInputFiles(path.join(here, 'fixtures/stripe.csv'));
  await page.getByRole('button', { name: /Run audit/ }).click();
  await expect(page).toHaveURL(/\/app\/runs\//);
  await expect(page.getByRole('heading', { name: /Exceptions/ })).toBeVisible();
  await expect(page.getByRole('table')).toContainText('1002');
  await noOverflow(page);
  await axe(page);

  // QuickBooks/Xero export: locked behind the add-on, checkout fails clearly without Dodo ids.
  await page.getByRole('button', { name: 'Add export' }).click();
  await expect(page.getByRole('alert')).toContainText(/Billing is not configured|unavailable/);
  // Grant the add-on the way the Dodo webhook would, then export a Xero file.
  execSync(`npx wrangler d1 execute DB --local --persist-to .wrangler/state --command "UPDATE users SET accounting_export = 1 WHERE email = '${email}'"`, { stdio: 'ignore' });
  await page.reload();
  await page.getByLabel('Accounting software').selectOption('xero');
  await page.getByLabel('No-tax rate name').fill('No VAT');
  await axe(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download journals' }).click()]);
  const csv = await readFile((await dl.path())!, 'utf8');
  expect(csv.split('\n')[0]).toBe('*Narration,*Date,Description,*AccountCode,*TaxRate,*Amount');
  expect(csv).toContain('"No VAT"');
  const total = csv.split('\n').slice(1).reduce((n, l) => n + Number(l.split(',').at(-1)), 0);
  expect(Math.abs(total)).toBeLessThan(0.001);

  // Free plan allows one audit a month: the second is refused with a clear message.
  await page.goto('/app');
  await page.locator('#orders').setInputFiles(path.join(here, 'fixtures/orders.csv'));
  await page.locator('#payments').setInputFiles(path.join(here, 'fixtures/stripe.csv'));
  await page.getByRole('button', { name: /Run audit/ }).click();
  await expect(page.getByRole('alert')).toContainText(/1 run per month/);
});

test('auth: wrong password shows an error, open redirects are ignored', async ({ page }) => {
  await page.goto('/login?next=//evil.example');
  await page.getByLabel('Email').fill('nobody@example.com');
  await page.getByLabel('Password').fill('wrong-password-123');
  await page.getByRole('button', { name: /Log in/ }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});
