import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Download } from 'lucide-react';
import { api, formatCents, type WebUser } from '@/lib/webApi';
import { useSeoMeta } from '@/lib/seo';
import { AppShell, ErrorNote } from './AppShell';
import { AccountingExport } from './AccountingExport';

type Exception = { id: string; category: string; issueType: string; orderId: string; gateway: string; orderDate: string; varianceCents: number; riskLevel: string; notes: string };
type RunDetail = { id: string; createdAt: string; gateway: string; report: { totalTransactions: number; totalIssues: number; totalLossCents: number; healthScore: number; summary: string; recommendations: string[] }; exceptions: Exception[] };

function toCsv(rows: Exception[]): string {
  const header = ['orderId', 'category', 'issueType', 'gateway', 'orderDate', 'varianceCents', 'riskLevel', 'notes'];
  // Leading = + - @ would run as formulas in Excel; prefix them so exported data stays data.
  const esc = (v: unknown) => `"${String(v ?? '').replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
  return [header.join(','), ...rows.map((r) => header.map((h) => esc(r[h as keyof Exception])).join(','))].join('\n');
}

export function WebRun() {
  const { id } = useParams();
  useSeoMeta({ title: 'Audit results | Fincile', description: 'Reconciliation run details.', path: '/app/runs', noindex: true });
  const [user, setUser] = useState<WebUser | null>(null);
  const [run, setRun] = useState<RunDetail | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<{ user: WebUser }>('/api/auth/me').then((m) => setUser(m.user)).catch(() => undefined);
    api<RunDetail>(`/api/runs/${id}`).then(setRun).catch((e: Error) => setError(e.message));
  }, [id]);

  const download = () => {
    if (!run) return;
    const url = URL.createObjectURL(new Blob([toCsv(run.exceptions)], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `fincile-exceptions-${run.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell user={user}>
      <Link to="/app" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft size={16} aria-hidden="true" />All audits</Link>
      {error ? (
        <div className="mt-6 max-w-lg"><ErrorNote>{error}</ErrorNote></div>
      ) : !run ? (
        <div className="mt-6 grid gap-4" aria-busy="true" aria-label="Loading audit">
          <span className="skeleton h-9 w-72" />
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <span key={i} className="skeleton h-24" />)}</div>
          <span className="skeleton h-64" />
        </div>
      ) : (
        <>
          <h1 className="mt-4 text-[2rem] font-semibold tracking-[-0.035em]">Audit of {new Date(run.createdAt).toLocaleDateString()}</h1>
          <dl className="panel mt-6 grid grid-cols-2 md:grid-cols-4">
            {[
              ['Transactions', String(run.report.totalTransactions), ''],
              ['Issues', String(run.report.totalIssues), ''],
              ['Identified impact', formatCents(run.report.totalLossCents), run.report.totalLossCents ? 'text-destructive' : ''],
              ['Health score', String(run.report.healthScore), ''],
            ].map(([k, v, c], i) => (
              <div key={k} className={`p-5 ${i % 2 ? 'border-l border-border' : ''} ${i > 1 ? 'border-t border-border md:border-t-0' : ''} ${i === 2 ? 'md:border-l' : ''}`}>
                <dt className="text-[0.8rem] text-muted-foreground">{k}</dt>
                <dd className={`num mt-1.5 text-2xl font-medium ${c}`}>{v}</dd>
              </div>
            ))}
          </dl>
          {run.report.summary && <p className="mt-6 max-w-[70ch] text-muted-foreground">{run.report.summary}</p>}
          {run.report.recommendations.length > 0 && (
            <ul className="mt-4 grid max-w-[70ch] gap-2">{run.report.recommendations.map((r) => <li key={r} className="border-l-2 border-primary pl-4 text-sm">{r}</li>)}</ul>
          )}

          <section className="mt-10" aria-labelledby="ex-h">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 id="ex-h" className="text-lg font-semibold">Exceptions <span className="num text-muted-foreground">({run.exceptions.length})</span></h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={download} disabled={run.exceptions.length === 0}><Download size={16} aria-hidden="true" />Download CSV</button>
            </div>
            {run.exceptions.length === 0 ? (
              <div className="panel grid place-items-center gap-2 px-6 py-14 text-center">
                <CheckCircle2 size={28} className="text-primary" aria-hidden="true" />
                <p className="font-medium">No exceptions found</p>
                <p className="text-sm text-muted-foreground">Every order in these files matched a payment.</p>
              </div>
            ) : (
              <div className="panel overflow-x-auto" tabIndex={0} role="region" aria-label="Table, scrolls sideways on small screens">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead className="font-mono text-[0.74rem] text-muted-foreground">
                    <tr>{['Order', 'Issue', 'Category', 'Date', 'Variance', 'Risk'].map((h) => <th key={h} scope="col" className={`px-5 py-3 font-medium ${h === 'Variance' ? 'text-right' : ''}`}>{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {run.exceptions.map((x) => (
                      <tr key={x.id} className="border-t border-border hover:bg-secondary">
                        <td className="num px-5 py-3.5">{x.orderId}</td>
                        <td className="px-5 py-3.5">{x.issueType}</td>
                        <td className="px-5 py-3.5 text-muted-foreground">{x.category}</td>
                        <td className="num px-5 py-3.5">{x.orderDate}</td>
                        <td className="num px-5 py-3.5 text-right text-destructive">{formatCents(x.varianceCents)}</td>
                        <td className="px-5 py-3.5"><span className="chip capitalize">{x.riskLevel}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <AccountingExport runId={run.id} user={user} />
        </>
      )}
    </AppShell>
  );
}
