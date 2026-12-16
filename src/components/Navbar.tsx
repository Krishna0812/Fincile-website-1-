import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import mark from '@/assets/fincile-mark.webp';
import { api } from '@/lib/webApi';
import { CLOSECHASE_LAUNCHED } from '@/lib/site';

const links = [
  { label: 'How it works', href: '/#how-it-works' },
  { label: 'What we detect', href: '/#what-we-detect' },
  { label: 'Pricing', href: '/pricing', route: true },
  // Tieout (code name closechase), the bookkeeper product: one click from every page.
  ...(CLOSECHASE_LAUNCHED ? [{ label: 'For bookkeepers', href: '/tieout', route: true }] : []),
  { label: 'Security', href: '/#security' },
  { label: 'Blog', href: '/blog', route: true },
];

/** `compact` hides the word on narrow screens, where the signed-in header needs the room. */
export function Brand({ to = '/', compact = false }: { to?: string; compact?: boolean }) {
  return (
    <Link to={to} className="flex shrink-0 items-center gap-2.5 text-[1.15rem] font-semibold tracking-[-0.03em]" aria-label="Fincile home">
      <img src={mark} alt="" width={49} height={24} className="h-6 w-auto" />
      <span className={compact ? 'hidden sm:inline' : undefined}>Fincile</span>
    </Link>
  );
}

const item = 'whitespace-nowrap rounded-lg px-2.5 py-2 xl:px-3 text-[0.92rem] text-muted-foreground transition-colors duration-200 hover:bg-secondary hover:text-foreground';

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);
  // Signed-in visitors see "Dashboard" instead of "Log in". A 401 just means signed out.
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    api('/api/auth/me').then(() => setSignedIn(true), () => {});
  }, []);

  // Border appears once the page scrolls; an observer, not a scroll listener.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(([e]) => setScrolled(!e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const close = () => setOpen(false);
  const render = (l: (typeof links)[number], cls: string) =>
    l.route ? (
      <Link key={l.href} to={l.href} className={cls} onClick={close}>{l.label}</Link>
    ) : (
      <a key={l.href} href={l.href} className={cls} onClick={close}>{l.label}</a>
    );

  return (
    <>
      <a href="#main" className="sr-only z-50 rounded-lg bg-foreground px-4 py-2 text-background focus:not-sr-only focus:fixed focus:left-4 focus:top-3">Skip to content</a>
      <div ref={sentinel} className="absolute top-0 h-px w-full" aria-hidden="true" />
      <header
        className={`sticky top-0 z-40 border-b bg-background/85 backdrop-blur-md transition-colors duration-300 supports-[backdrop-filter]:bg-background/75 ${
          scrolled ? 'border-border' : 'border-transparent'
        }`}
      >
        <nav className="wrap flex h-16 items-center gap-6" aria-label="Main">
          <Brand />
          <div className="hidden items-center gap-1 lg:flex">{links.map((l) => render(l, item))}</div>
          <div className="ml-auto hidden items-center gap-1.5 lg:flex">
            {signedIn ? (
              <Link to="/app/dashboard" className="btn btn-primary btn-sm">Dashboard</Link>
            ) : (
              <>
                <Link to="/login" className={item}>Log in</Link>
                <Link to="/signup" className="btn btn-primary btn-sm">Start free audit</Link>
              </>
            )}
          </div>
          <button
            type="button"
            className="ml-auto grid h-11 w-11 place-items-center rounded-lg border border-input lg:hidden"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </button>
        </nav>
        {open && (
          <div id="mobile-menu" className="wrap border-t border-border pb-6 pt-2 lg:hidden">
            {links.map((l) => render(l, 'block border-b border-border py-3.5 text-base'))}
            {signedIn ? (
              <Link to="/app/dashboard" className="btn btn-primary mt-5 w-full" onClick={close}>Dashboard</Link>
            ) : (
              <>
                <Link to="/login" className="block border-b border-border py-3.5 text-base" onClick={close}>Log in</Link>
                <Link to="/signup" className="btn btn-primary mt-5 w-full" onClick={close}>Start free audit</Link>
              </>
            )}
          </div>
        )}
      </header>
    </>
  );
}
