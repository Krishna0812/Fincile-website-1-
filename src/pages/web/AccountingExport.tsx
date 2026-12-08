import { useState } from 'react';
import { BookOpenCheck, Download, Loader2 } from 'lucide-react';
import { api, type WebUser } from '@/lib/webApi';
import { ACCOUNTING_EXPORT, money } from '@/lib/site';
import { ErrorNote } from './AppShell';

type Format = 'quickbooks' | 'xero';
const FIELDS = [
  ['clearing', 'Clearing or bank account'],
  ['sales', 'Sales'],
  ['refunds', 'Refunds'],
  ['fees', 'Payment fees'],
  ['chargebacks', 'Chargebacks'],
] as const;
// Same defaults as functions/lib/accounting-export.ts DEFAULT_ACCOUNTS.
const DEFAULTS: Record<Format, Record<(typeof FIELDS)[number][0], string>> = {
  quickbooks: { clearing: 'Payment Clearing', sales: 'Sales', refunds: 'Refunds', fees: 'Merchant Fees', chargebacks: 'Chargebacks' },
  xero: { clearing: '610', sales: '200', refunds: '210', fees: '404', chargebacks: '405' },
};

export function AccountingExport({ runId, user }: { runId: string; user: WebUser | null }) {
  const [format, setFormat] = useState<Format>('quickbooks');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!user) return null;

  if (!user.accounting_export) {
    const buy = async () => {
      setBusy(true);
      setError('');
      try {
        const { checkoutUrl } = await api<{ checkoutUrl: string }>('/api/billing/checkout', { method: 'POST', body: JSON.stringify({ plan: ACCOUNTING_EXPORT.id }) });
        window.location.assign(checkoutUrl);
      } catch (e) {
        setError((e as Error).message);
        setBusy(false);
      }
    };
    return (
      <section className="panel mt-10 grid gap-4 p-6 md:grid-cols-[1fr_auto] md:items-center" aria-labelledby="acct-h">
        <div>
          <h2 id="acct-h" className="flex items-center gap-2 text-lg font-semibold"><BookOpenCheck size={20} className="text-primary" aria-hidden="true" />Send this audit to QuickBooks or Xero</h2>
          <p className="mt-1.5 max-w-[60ch] text-sm text-muted-foreground">Get balanced payout journals (sales, refunds, fees, chargebacks) ready to import. Add-on, {money(ACCOUNTING_EXPORT.monthly)}/month, 14-day free trial.</p>
          {error && <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>}
        </div>
        <button type="button" className="btn btn-primary" onClick={buy} disabled={busy} aria-busy={busy}>
          {busy && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}Add export
        </button>
      </section>
    );
  }

  const download = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const q = new URLSearchParams();
    for (const [k, v] of new FormData(e.currentTarget)) if (String(v).trim()) q.set(k, String(v).trim());
    try {
      const res = await fetch(`/api/runs/${runId}/export?${q}`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || `Export failed (${res.status})`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `fincile-${format}-journals-${runId.slice(0, 8)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel mt-10 p-6" aria-labelledby="acct-h">
      <h2 id="acct-h" className="flex items-center gap-2 text-lg font-semibold"><BookOpenCheck size={20} className="text-primary" aria-hidden="true" />Export to QuickBooks or Xero</h2>
      <p className="mt-1.5 max-w-[70ch] text-sm text-muted-foreground">
        One balanced journal per payout day and currency. {format === 'quickbooks'
          ? 'In QuickBooks Online, go to Settings, Import data, Journal entries. Use account names from your chart of accounts.'
          : 'In Xero, go to Accounting, Manual journals, Import. Use account codes from your chart of accounts.'}
      </p>
      <form key={format} className="mt-5 grid gap-4 md:grid-cols-3" onSubmit={download}>
        <div className="grid gap-1.5">
          <label htmlFor="format" className="text-sm font-medium">Accounting software</label>
          <select id="format" name="format" className="field-input" value={format} onChange={(e) => setFormat(e.target.value as Format)}>
            <option value="quickbooks">QuickBooks Online</option>
            <option value="xero">Xero</option>
          </select>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="dateOrder" className="text-sm font-medium">Date format</label>
          <select id="dateOrder" name="dateOrder" className="field-input" defaultValue={format === 'xero' ? 'dmy' : 'mdy'}>
            <option value="mdy">MM/DD/YYYY</option>
            <option value="dmy">DD/MM/YYYY</option>
          </select>
        </div>
        {format === 'xero' && (
          <div className="grid gap-1.5">
            <label htmlFor="taxRate" className="text-sm font-medium">No-tax rate name</label>
            <input id="taxRate" name="taxRate" className="field-input" defaultValue="Tax Exempt" maxLength={60} aria-describedby="taxRate-hint" />
            <p id="taxRate-hint" className="text-xs text-muted-foreground">For example No VAT (UK) or BAS Excluded (AU).</p>
          </div>
        )}
        {FIELDS.map(([key, label]) => (
          <div key={key} className="grid gap-1.5">
            <label htmlFor={`acct-${key}`} className="text-sm font-medium">{label} {format === 'xero' ? 'code' : 'account'}</label>
            <input id={`acct-${key}`} name={key} className="field-input" defaultValue={DEFAULTS[format][key]} maxLength={100} required />
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-3 md:col-span-3">
          <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}Download journals
          </button>
          {error && <ErrorNote>{error}</ErrorNote>}
        </div>
      </form>
    </section>
  );
}
