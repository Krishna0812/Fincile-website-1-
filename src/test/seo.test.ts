/**
 * SEO checks that are easy to break by accident: the sitemap, the prerender
 * list and the blog must name the same pages, every page needs a lastmod,
 * titles and descriptions must fit in search results, and the homepage FAQ
 * markup must match the FAQ that visitors can read.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { markdownPosts } from '@/lib/posts';
import { faqs } from '@/lib/faqs';
import { HOME_DESCRIPTION, HOME_TITLE, homeStructuredData } from '@/lib/home-seo';

const root = path.resolve(__dirname, '../..');
const read = (p: string) => readFileSync(path.join(root, p), 'utf8');
const SITE = 'https://www.getfincile.com';
// Account pages: real routes, but kept out of the sitemap on purpose.
const APP_PATHS = ['/signup', '/login'];

const sitemap = read('public/sitemap.xml');
const sitemapUrls = [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => m[1]);
const sitemapPaths = sitemapUrls.map((u) => u.match(/<loc>([^<]+)<\/loc>/)![1].replace(SITE, '') || '/');
const prerenderPaths = [...read('scripts/prerender.mjs').match(/const routes = \[([\s\S]*?)\];/)![1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);

describe('sitemap and prerender', () => {
  it('list the same pages', () => {
    expect([...sitemapPaths].sort()).toEqual([...prerenderPaths].sort());
  });

  it('include every markdown post', () => {
    for (const post of markdownPosts) {
      expect(sitemapPaths).toContain(`/blog/${post.slug}`);
    }
  });

  it('give every page a lastmod date', () => {
    for (const u of sitemapUrls) expect(u).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
  });

  it('match the page list in llms.txt', () => {
    const llms = read('public/llms.txt');
    for (const p of sitemapPaths) expect(llms, p).toContain(`${SITE}${p}`);
  });

  it('point robots.txt at the sitemap', () => {
    expect(read('public/robots.txt')).toContain(`Sitemap: ${SITE}/sitemap.xml`);
  });
});

describe('titles and descriptions fit in search results', () => {
  it('homepage', () => {
    expect(HOME_TITLE.length).toBeLessThanOrEqual(60);
    expect(HOME_DESCRIPTION.length).toBeLessThanOrEqual(155);
  });

  it('markdown posts, with no duplicates', () => {
    for (const post of markdownPosts) {
      expect(post.seoTitle.length, post.slug).toBeLessThanOrEqual(60);
      expect(post.description.length, post.slug).toBeLessThanOrEqual(160);
    }
    const titles = markdownPosts.map((p) => p.seoTitle);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it('markdown posts only link to pages that exist', () => {
    for (const post of markdownPosts) {
      for (const m of post.body.matchAll(/\]\((\/[^)\s#]*)/g)) {
        expect([...prerenderPaths, ...APP_PATHS], `${post.slug} links to ${m[1]}`).toContain(m[1]);
      }
    }
  });
});

describe('structured data', () => {
  const html = read('index.html');

  it('the shared page shell carries no FAQ or product markup, so other pages do not inherit it', () => {
    expect(html).not.toContain('FAQPage');
    expect(html).not.toContain('SoftwareApplication');
  });

  it('homepage FAQ markup matches the visible FAQ word for word', () => {
    const graph = homeStructuredData()['@graph'] as Record<string, unknown>[];
    const faqPage = graph.find((g) => g['@type'] === 'FAQPage') as { mainEntity: { name: string; acceptedAnswer: { text: string } }[] };
    expect(faqPage.mainEntity.map((q) => q.name)).toEqual(faqs.map((f) => f.q));
    expect(faqPage.mainEntity.map((q) => q.acceptedAnswer.text)).toEqual(faqs.map((f) => f.a));
  });

  it('FAQ answers describe the upload product, not a store connection', () => {
    for (const f of faqs) {
      expect(f.a).not.toMatch(/connects (to|directly)|Most Fincile customers/i);
    }
  });

  it('page shell makes no "11+" gateway claim', () => {
    expect(html).not.toContain('11+');
  });
});

describe('site copy matches what the product supports', () => {
  const files = [
    'index.html',
    'public/llms.txt',
    ...['src/components', 'src/pages', 'src/lib', 'content/blog'].flatMap((dir) =>
      readdirSync(path.join(root, dir), { recursive: true })
        .map(String)
        .filter((f) => /\.(tsx?|md)$/.test(f) && !f.includes('.test.'))
        .map((f) => `${dir}/${f}`),
    ),
  ];
  const copy = files.map((f) => ({ f, text: read(f) }));

  it('names the gateway count the code really detects', () => {
    const union = read('functions/lib/types.ts').match(/export type GatewayType =([\s\S]*?);/)![1];
    const gateways = [...union.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]).filter((g) => g !== 'generic_csv' && g !== 'unknown');
    // Copy names Shopify Payments, PayPal and Stripe, then "and N more".
    const more = gateways.length - 3;
    expect(more).toBe(8);
    for (const { f, text } of copy) {
      for (const m of text.matchAll(/and (\d+) more gateways|Stripe and (\d+) more\b/g)) {
        expect(Number(m[1] ?? m[2]), f).toBe(more);
      }
      expect(text, f).not.toMatch(/\d+\+ (payment )?gateways|\d+ other (payment )?gateways|Klarna and \d+ more/);
    }
  });

  it('never offers a PDF report, since the app exports CSV only', () => {
    for (const { f, text } of copy) {
      for (const line of text.split('\n').filter((l) => /PDF/.test(l))) {
        // Fine: generic buying advice, CloseChase's browser print button, PDF as an accepted upload type,
        // and the billing page's invoice download (a payment-provider invoice, not a report).
        // Not fine: any claim that Fincile generates a PDF report or export.
        expect(line, f).toMatch(/You need a file you can hand over, such as a CSV or PDF\.|Print or save PDF|'\.pdf,|PDF, PNG, JPG|>Download PDF<span className="sr-only"> for /);
      }
    }
  });
});
