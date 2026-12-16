import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, Settings } from 'lucide-react';
import { Brand } from '@/components/Navbar';
import { api, type WebUser } from '@/lib/webApi';
import { statusLine } from '@/lib/billing';

/** Frame for signed-in pages. `user` is null while the session loads. */
const navLink = 'rounded-lg px-2 py-2 sm:px-3 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground aria-[current=page]:bg-secondary aria-[current=page]:text-foreground';

/** `closechase` shows the product switcher (feature flag); `plan` overrides the plan chip for the current product. */
export function AppShell({ user, children, closechase, plan, product }: {
  user: WebUser | null; children: React.ReactNode; closechase?: boolean; plan?: string; product?: 'dashboard' | 'payments' | 'closechase' | 'pricing'; /** Tab to highlight; none on Account and Admin. */
}) {
  const navigate = useNavigate();
  const logout = async () => {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    navigate('/login');
  };
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-md">
        <nav className="wrap flex h-16 items-center gap-2 sm:gap-4" aria-label="Account">
          <Brand to="/app/dashboard" compact />
          <div className="flex gap-1 sm:ml-4" role="group" aria-label="Sections">
            <Link to="/app/dashboard" className={navLink} aria-current={product === 'dashboard' ? 'page' : undefined}><span className="sm:hidden">Home</span><span className="hidden sm:inline">Dashboard</span></Link>
            <Link to="/app" className={navLink} aria-current={product === 'payments' ? 'page' : undefined}><span className="sm:hidden">Audits</span><span className="hidden sm:inline">Payout audit</span></Link>
            {closechase && <Link to="/app/closechase" className={navLink} aria-current={product === 'closechase' ? 'page' : undefined}>Tieout</Link>}
            <Link to="/app/pricing" className={`${navLink} hidden sm:block`} aria-current={product === 'pricing' ? 'page' : undefined}>Pricing</Link>
          </div>
          {user?.role === 'admin' && <Link to="/admin" className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground">Admin</Link>}
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            {user ? <span className="chip hidden capitalize sm:inline-flex">{plan ?? user.plan}</span> : <span className="skeleton hidden h-6 w-14 sm:block" />}
            <Link to="/app/billing" className="btn btn-ghost btn-sm px-2 sm:px-3"><Settings size={16} aria-hidden="true" /><span className="sr-only sm:not-sr-only">Account</span></Link>
            <button type="button" onClick={logout} className="btn btn-ghost btn-sm px-2 sm:px-3"><LogOut size={16} aria-hidden="true" /><span className="sr-only sm:not-sr-only">Log out</span></button>
          </div>
        </nav>
      </header>
      <BillingBanner user={user} />
      <main id="main" className="wrap py-10 md:py-14">{children}</main>
    </div>
  );
}

/**
 * Shown on every app page when payment failed, so nobody loses access by surprise.
 * Owners and admins get a link to fix it; members are told who can.
 */
export function BillingBanner({ user }: { user: WebUser | null }) {
  const { pathname } = useLocation();
  const b = user?.billing;
  if (!b || b.state !== 'past_due' || pathname === '/app/billing') return null;
  return (
    <div role="alert" className="border-b border-destructive/30 bg-destructive/10">
      <p className="wrap flex flex-wrap items-center gap-x-3 gap-y-1 py-3 text-sm text-destructive">
        <span>{statusLine(b)}</span>
        {b.canManage
          ? <Link to="/app/billing" className="font-semibold underline underline-offset-2">Fix payment</Link>
          : <span>Ask your account owner to update the card.</span>}
      </p>
    </div>
  );
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  return <p role="alert" className="rounded-lg bg-destructive/10 px-3.5 py-3 text-sm text-destructive">{children}</p>;
}
