/**
 * Site claims match what the product does: Shopify install links go to the live
 * App Store listing, start and log in go to the website's own account pages,
 * prices and trial wording match the website plans, and example figures are
 * labelled as examples.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { ReactElement } from 'react';
import Hero from '@/components/Hero';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import EarlyAccess from '@/components/EarlyAccess';
import HowItWorks from '@/components/HowItWorks';
import Security from '@/components/Security';
import BusinessOutcomes from '@/components/BusinessOutcomes';
import { homeStructuredData } from '@/lib/home-seo';

beforeAll(() => {
  // jsdom has no IntersectionObserver / matchMedia; the animation hooks need them.
  if (!('IntersectionObserver' in window)) {
    (window as unknown as Record<string, unknown>).IntersectionObserver = class {
      observe() {} unobserve() {} disconnect() {} takeRecords() { return []; }
    };
  }
  if (!window.matchMedia) {
    window.matchMedia = ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
  }
});

const show = (el: ReactElement) => render(<MemoryRouter>{el}</MemoryRouter>).container;
const text = (c: HTMLElement) => (c.textContent || '').replace(/\s+/g, ' ');
const links = (c: HTMLElement) => Array.from(c.querySelectorAll('a')).map((a) => ({ text: (a.textContent || '').trim(), href: a.getAttribute('href') }));

describe('install and log in links', () => {
  it('the site stands alone: no link to the Shopify app, its listing or its domain', () => {
    const root = path.resolve(__dirname, '../..');
    const dirs = ['src/components', 'src/pages', 'src/pages/web', 'src/lib', 'content/blog', 'public'];
    for (const d of dirs) {
      for (const f of readdirSync(path.join(root, d)).filter((x) => /\.(tsx?|md|txt|xml|html)$|^_redirects$/.test(x))) {
        const src = readFileSync(path.join(root, d, f), 'utf8');
        expect(src, `${d}/${f}`).not.toMatch(/apps\.shopify\.com|app\.getfincile\.com/);
      }
    }
    const foot = links(show(<Footer />));
    expect(foot).toContainEqual({ text: 'Privacy policy', href: '/privacy' });
    expect(foot).toContainEqual({ text: 'Terms of service', href: '/terms' });
  });

  it('start buttons go to the website signup; Log in goes to the website login', () => {
    for (const el of [<EarlyAccess />, <HowItWorks />]) {
      const starts = links(show(el)).filter((l) => /start/i.test(l.text));
      expect(starts.length).toBeGreaterThan(0);
      for (const l of starts) expect(l.href).toBe('/signup');
    }
    // The hero's one action is an email form that goes to the same signup page (also without JavaScript).
    const hero = show(<Hero />).querySelector('form');
    expect(hero?.getAttribute('action')).toBe('/signup');
    expect(hero?.querySelector('button[type="submit"]')?.textContent).toMatch(/start free audit/i);
    for (const l of links(show(<Hero />)).filter((l) => /start/i.test(l.text))) expect(l.href).toBe('/signup');
    const nav = links(show(<Navbar />));
    expect(nav).toContainEqual({ text: 'Log in', href: '/login' });
    expect(nav).toContainEqual({ text: 'Start free audit', href: '/signup' });
  });

  it('no page links to the old 404 listing, and app.getfincile.com is not linked', () => {
    const root = path.resolve(__dirname, '..');
    const files = [...readdirSync(path.join(root, 'components')).map((f) => path.join(root, 'components', f)), ...readdirSync(path.join(root, 'pages')).map((f) => path.join(root, 'pages', f))]
      .filter((f) => /\.tsx?$/.test(f));
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toContain('fincile-revenue-reconciliation');
      expect(src, f).not.toContain('href="https://app.getfincile.com"');
    }
  });
});

describe('prices, trial and example claims', () => {
  it('no old prices; one plan from $29/month; Free plan plus trial on paid plans', () => {
    const footer = text(show(<Footer />));
    const start = text(show(<EarlyAccess />));
    for (const t of [footer, start]) expect(t).not.toMatch(/founding|\$28|\$39|\$44|\$49|\$89|\$249|20% less/i);
    expect(footer).toContain('Free plan, plus a 14-day free trial on paid plans.');
    expect(footer).toContain('One plan covers the payout audit and Tieout, from $29/month.');
    expect(footer).not.toContain('free trial on all plans');
  });

  it('headline checks, not fixes; no "recover lost revenue"', () => {
    const hero = text(show(<Hero />));
    expect(hero).toContain('Check Shopify orders against all your gateways at once.');
    expect(hero).toContain('No app to install');
    expect(hero).not.toMatch(/automatically fix|recover lost revenue/i);
  });

  it('no claims the web app cannot back up: no PDF export, no "connect", no "11+"', () => {
    for (const el of [<Hero />, <HowItWorks />]) {
      const t = text(show(el));
      expect(t).not.toMatch(/PDF export|Upload or connect|11\+/);
    }
  });

  it('Get Started: first audit free, up to 100 orders', () => {
    const start = text(show(<EarlyAccess />));
    expect(start).toContain('Run your first audit free (up to 100 orders). See exactly what your store might be missing before you pay anything.');
  });

  it('privacy wording names the service providers', () => {
    const sec = text(show(<Security />));
    expect(sec).toContain('Your data is never sold and is only used to run Fincile. We use a few trusted service providers (Cloudflare for hosting, Resend for email) to run the service.');
    expect(sec).toContain('We keep audit results, not your uploaded files.');
  });

  it('example figures are labelled', () => {
    const hero = text(show(<Hero />));
    expect(hero).toContain('Example audit using test data.');
    const outcomes = text(show(<BusinessOutcomes />));
    expect(outcomes).toContain('Illustration, not a result.');
    expect(outcomes).toContain("For example, if 1% of payments don't match on a $500K/month store, that's $5,000 a month to look into.");
  });

  it('no em dashes in marketing copy', () => {
    for (const el of [<Hero />, <Footer />, <EarlyAccess />, <HowItWorks />, <Security />, <BusinessOutcomes />]) {
      expect(text(show(el))).not.toMatch(/—/);
    }
  });

  it('SEO copy: no "fix automatically", trial wording on paid plans only', () => {
    const root = path.resolve(__dirname, '../..');
    const html = readFileSync(path.join(root, 'index.html'), 'utf8');
    const llms = readFileSync(path.join(root, 'public/llms.txt'), 'utf8');
    for (const s of [html, llms]) {
      expect(s).not.toMatch(/Fix Your Shopify Payout Mismatches Automatically|14-day free trial, no credit card required|14-day free trial\."/);
    }
    // The offer lives in the homepage's own structured data, not the shared shell.
    const offer = JSON.stringify(homeStructuredData());
    expect(offer).toContain('Free plan, plus a 14-day free trial on paid plans.');
    expect(offer).toContain('Paid plans from $29/month.');
  });
});

describe('platform pages', () => {
  const root = path.resolve(__dirname, '../..');
  it('security page claims no certification and links support', async () => {
    const { default: SecurityPage } = await import('@/pages/SecurityPage');
    const t = text(show(<SecurityPage />));
    expect(t).toContain('Fincile does not hold SOC 2, ISO 27001 or any other security certification.');
    expect(t).toContain('We keep audit results, not your uploaded files.');
    expect(t).not.toMatch(/SOC 2 (certified|compliant)|ISO 27001 certified|HIPAA|bank-grade|military-grade/i);
    expect(t).not.toMatch(/—/);
  });

  it('Tieout (CloseChase) stays unpublished until launched: no route, prerender or sitemap entry', async () => {
    const { CLOSECHASE_LAUNCHED } = await import('@/lib/site');
    if (CLOSECHASE_LAUNCHED) return;
    const { default: SecurityPage } = await import('@/pages/SecurityPage');
    expect(text(show(<SecurityPage />))).not.toMatch(/CloseChase|Tieout|upload link/i);
    expect(readFileSync(path.join(root, 'scripts/prerender.mjs'), 'utf8')).not.toMatch(/\/closechase|\/tieout/);
    expect(readFileSync(path.join(root, 'public/sitemap.xml'), 'utf8')).not.toMatch(/\/closechase|\/tieout/);
    expect(text(show(<Footer />))).not.toMatch(/CloseChase|Tieout/);
  });

  it('once launched, Tieout is one click from the nav, footer and pricing page', async () => {
    const { CLOSECHASE_LAUNCHED } = await import('@/lib/site');
    if (!CLOSECHASE_LAUNCHED) return;
    expect(links(show(<Navbar />))).toContainEqual({ text: 'For bookkeepers', href: '/tieout' });
    expect(links(show(<Footer />))).toContainEqual({ text: 'Tieout for bookkeepers', href: '/tieout' });
    const { default: Pricing } = await import('@/pages/Pricing');
    expect(links(show(<Pricing />)).some((l) => l.href === '/tieout')).toBe(true);
  });

  it('Tieout landing names the virus-scan limit and the agreed prices', async () => {
    const { default: CloseChaseLanding } = await import('@/pages/CloseChaseLanding');
    const t = text(show(<CloseChaseLanding />));
    expect(t).toContain('Files are not scanned for viruses.');
    for (const p of ['$29', '$59', '$99']) expect(t).toContain(p);
    expect(t).not.toMatch(/—|certified|bank-grade/i);
  });

  it('analytics never loads on pages whose URL carries a secret token', () => {
    const html = readFileSync(path.join(root, 'index.html'), 'utf8');
    expect(html).toMatch(/upload\\\/\|reset\|join/);
    expect(html).toContain('!/token/i.test(location.search)');
    const robots = readFileSync(path.join(root, 'public/robots.txt'), 'utf8');
    for (const p of ['/upload/', '/reset', '/join', '/verify']) expect(robots).toContain(`Disallow: ${p}`);
  });
});
