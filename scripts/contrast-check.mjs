// Checks WCAG 2.x contrast for the design tokens in src/index.css (light :root and .dark).
// Usage: node scripts/contrast-check.mjs   (exits 1 if any pair fails)
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");
const block = (sel) => {
  const i = css.indexOf(sel + " {");
  return css.slice(i, css.indexOf("}", i));
};
const tokens = (src) =>
  Object.fromEntries([...src.matchAll(/--([a-z0-9-]+):\s*(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%/g)]
    .map((m) => [m[1], [+m[2], +m[3], +m[4]]]));

const hslToRgb = ([h, s, l]) => {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
};
const lum = (rgb) => {
  const [r, g, b] = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [x, y] = [lum(hslToRgb(a)), lum(hslToRgb(b))].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

// [foreground, background, minimum]; 4.5 for text, 3 for UI boundaries and focus rings.
const pairs = [
  ["foreground", "background", 4.5], ["foreground", "card", 4.5], ["foreground", "secondary", 4.5],
  ["muted-foreground", "background", 4.5], ["muted-foreground", "card", 4.5], ["muted-foreground", "secondary", 4.5],
  ["primary", "background", 4.5], ["primary", "card", 4.5], ["primary-foreground", "primary", 4.5],
  ["accent-foreground", "accent", 4.5], ["accent-foreground", "background", 4.5],
  ["destructive", "background", 4.5], ["destructive-foreground", "destructive", 4.5],
  ["text-secondary", "background", 4.5],
  ["input", "background", 3], ["input", "card", 3], ["ring", "background", 3], ["ring", "card", 3], ["ring", "secondary", 3],
];

let failed = 0;
for (const [name, sel] of [["light", ":root"], ["dark", ".dark"]]) {
  const t = tokens(block(sel));
  for (const [fg, bg, min] of pairs) {
    if (!t[fg] || !t[bg]) { console.log(`?  ${name} ${fg} on ${bg}: token missing`); failed++; continue; }
    const r = ratio(t[fg], t[bg]);
    const ok = r >= min;
    if (!ok) failed++;
    console.log(`${ok ? "ok" : "FAIL"} ${name.padEnd(5)} ${fg} on ${bg}: ${r.toFixed(2)} (min ${min})`);
  }
}
if (failed) { console.error(`\n${failed} pair(s) below WCAG AA`); process.exit(1); }
console.log("\nAll pairs meet WCAG AA.");
