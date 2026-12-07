import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, ApiError, formatCents, type WebUser } from "@/lib/webApi";
import { useSeoMeta } from "@/lib/seo";

type RunRow = { id: string; created_at: string; gateway: string; total_transactions: number; total_issues: number; total_loss_cents: number; health_score: number };

async function readFile(file: File | undefined): Promise<string> {
  if (!file) throw new Error("Choose both CSV files");
  return file.text();
}

export function WebDashboard() {
  const navigate = useNavigate();
  useSeoMeta({ title: "Dashboard | Fincile", description: "Your Fincile reconciliation dashboard.", path: "/app", noindex: true });

  const [user, setUser] = useState<WebUser | null>(null);
  const [runs, setRuns] = useState<RunRow[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const me = await api<{ user: WebUser }>("/api/auth/me").catch(() => null);
    if (!me) return navigate("/login");
    setUser(me.user);
    const list = await api<{ runs: RunRow[] }>("/api/runs");
    setRuns(list.runs);
  };

  useEffect(() => {
    load();
    // Runs once on mount; load is stable for this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runReconciliation = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      const shopifyCsv = await readFile(form.get("orders") as File);
      const gatewayCsv = await readFile(form.get("payments") as File);
      const result = await api<{ id: string }>("/api/runs", {
        method: "POST",
        body: JSON.stringify({ shopifyCsv, gatewayCsv, merchantName: form.get("merchantName") || "" }),
      });
      navigate(`/app/runs/${result.id}`);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  const upgrade = async () => {
    setError("");
    try {
      const { checkoutUrl } = await api<{ checkoutUrl: string }>("/api/billing/checkout", { method: "POST" });
      window.location.href = checkoutUrl;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout unavailable");
    }
  };

  const logout = async () => {
    await api("/api/auth/logout", { method: "POST" });
    navigate("/login");
  };

  if (!user) return <p className="p-8">Loading…</p>;

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-10">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Fincile dashboard</h1>
        <div className="flex gap-2">
          {user.role === "admin" && <Link to="/admin" className="underline">Admin</Link>}
          <Button variant="outline" onClick={logout}>Log out</Button>
        </div>
      </div>

      <Card>
        <CardHeader><CardTitle>Plan</CardTitle></CardHeader>
        <CardContent className="flex items-center justify-between">
          <p>
            {user.plan === "paid"
              ? "Paid plan: unlimited runs, up to 10,000 rows per file."
              : "Free plan: 1 run a month, up to 100 rows per file."}
          </p>
          {user.plan === "free" && <Button onClick={upgrade}>Upgrade to paid</Button>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>New reconciliation</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={runReconciliation} className="space-y-4">
            <div className="space-y-1">
              <Label htmlFor="merchantName">Store name</Label>
              <Input id="merchantName" name="merchantName" maxLength={120} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="orders">Orders CSV (order ID, amount, date)</Label>
              <Input id="orders" name="orders" type="file" accept=".csv,text/csv" required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="payments">Payment processor CSV</Label>
              <Input id="payments" name="payments" type="file" accept=".csv,text/csv" required />
            </div>
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            <Button type="submit" disabled={busy}>{busy ? "Reconciling…" : "Run reconciliation"}</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Past runs</CardTitle></CardHeader>
        <CardContent>
          {runs.length === 0 ? (
            <p className="text-sm">No runs yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left"><th>Date</th><th>Gateway</th><th>Transactions</th><th>Issues</th><th>Loss</th><th>Health</th></tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id} className="border-t">
                    <td><Link to={`/app/runs/${r.id}`} className="underline">{new Date(r.created_at).toLocaleString()}</Link></td>
                    <td>{r.gateway}</td>
                    <td>{r.total_transactions}</td>
                    <td>{r.total_issues}</td>
                    <td>{formatCents(r.total_loss_cents)}</td>
                    <td>{r.health_score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
