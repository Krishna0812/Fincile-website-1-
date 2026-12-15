import { useEffect, useState } from 'react';
import { api, ApiError, type WebUser } from '@/lib/webApi';
import { useSeoMeta } from '@/lib/seo';
import { AppShell, ErrorNote } from './AppShell';

type AdminUser = { id: string; email: string; name: string; role: string; plan: string; plan_status: string; created_at: string; run_count: number };

export function WebAdmin() {
  useSeoMeta({ title: 'Admin | Fincile', description: 'Fincile admin.', path: '/admin', noindex: true });
  const [me, setMe] = useState<WebUser | null>(null);
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<{ user: WebUser }>('/api/auth/me').then((m) => setMe(m.user)).catch(() => undefined);
    api<{ users: AdminUser[] }>('/api/admin/users')
      .then((d) => setUsers(d.users))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load users'));
  }, []);

  return (
    <AppShell user={me}>
      <h1 className="display text-[2.5rem] font-semibold tracking-[-0.035em]">Website users</h1>
      <div className="mt-6">
        {error ? (
          <ErrorNote>{error}</ErrorNote>
        ) : !users ? (
          <div className="panel grid gap-3 p-6">{[0, 1, 2].map((i) => <span key={i} className="skeleton h-6" />)}</div>
        ) : users.length === 0 ? (
          <p className="panel p-10 text-center text-muted-foreground">No users yet.</p>
        ) : (
          <div className="panel overflow-x-auto" tabIndex={0} role="region" aria-label="Table, scrolls sideways on small screens">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="font-mono text-[0.74rem] text-muted-foreground">
                <tr>{['Email', 'Role', 'Plan', 'Status', 'Audits', 'Joined'].map((h) => <th key={h} scope="col" className="px-5 py-3 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-t border-border">
                    <td className="px-5 py-3.5">{u.email}</td>
                    <td className="px-5 py-3.5">{u.role}</td>
                    <td className="px-5 py-3.5 capitalize">{u.plan}</td>
                    <td className="px-5 py-3.5 text-muted-foreground">{u.plan_status}</td>
                    <td className="num px-5 py-3.5">{u.run_count}</td>
                    <td className="num px-5 py-3.5">{new Date(u.created_at).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}
