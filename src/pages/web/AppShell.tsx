import { Link, useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { Brand } from '@/components/Navbar';
import { api, type WebUser } from '@/lib/webApi';

/** Frame for signed-in pages. `user` is null while the session loads. */
export function AppShell({ user, children }: { user: WebUser | null; children: React.ReactNode }) {
  const navigate = useNavigate();
  const logout = async () => {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    navigate('/login');
  };
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-md">
        <nav className="wrap flex h-16 items-center gap-4" aria-label="Account">
          <Brand />
          <Link to="/app" className="ml-4 hidden rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground sm:block">Audits</Link>
          {user?.role === 'admin' && <Link to="/admin" className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground">Admin</Link>}
          <div className="ml-auto flex items-center gap-2">
            {user ? <span className="chip capitalize">{user.plan}</span> : <span className="skeleton h-6 w-14" />}
            <button type="button" onClick={logout} className="btn btn-ghost btn-sm"><LogOut size={16} aria-hidden="true" />Log out</button>
          </div>
        </nav>
      </header>
      <main id="main" className="wrap py-10 md:py-14">{children}</main>
    </div>
  );
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  return <p role="alert" className="rounded-lg bg-destructive/10 px-3.5 py-3 text-sm text-destructive">{children}</p>;
}
