import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, formatCents } from "@/lib/webApi";
import { useSeoMeta } from "@/lib/seo";

type Exception = { id: string; category: string; issueType: string; orderId: string; gateway: string; orderDate: string; varianceCents: number; riskLevel: string; notes: string };
type RunDetail = { id: string; createdAt: string; gateway: string; report: { totalTransactions: number; totalIssues: number; totalLossCents: number; healthScore: number; summary: string; recommendations: string[] }; exceptions: Exception[] };

function toCsv(rows: Exception[]): string {
  const header = ["orderId", "category", "issueType", "gateway", "orderDate", "varianceCents", "riskLevel", "notes"];
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return [header.join(","), ...rows.map((r) => header.map((h) => esc(r[h as keyof Exception])).join(","))].join("\n");
}

export function WebRun() {
  const { id } = useParams();
  useSeoMeta({ title: "Run | Fincile", description: "Reconciliation run details.", path: "/app/runs", noindex: true });

  const [run, setRun] = useState<RunDetail | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<RunDetail>(`/api/runs/${id}`).then(setRun).catch((e: Error) => setError(e.message));
  }, [id]);

  if (error) return <div className="p-8"><p role="alert" className="text-red-600">{error}</p><Link to="/app" className="underline">Back</Link></div>;
  if (!run) return <p className="p-8">Loading…</p>;

  const download = () => {
    const url = URL.createObjectURL(new Blob([toCsv(run.exceptions)], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `fincile-exceptions-${run.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10">
      <Link to="/app" className="underline">← Dashboard</Link>
      <h1 className="text-2xl font-bold">Run {new Date(run.createdAt).toLocaleString()}</h1>
      <Card>
        <CardHeader><CardTitle>Summary</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>Transactions: {run.report.totalTransactions} · Issues: {run.report.totalIssues} · Loss: {formatCents(run.report.totalLossCents)} · Health: {run.report.healthScore}</p>
          <p>{run.report.summary}</p>
          <ul className="list-disc pl-5">{run.report.recommendations.map((r) => <li key={r}>{r}</li>)}</ul>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Exceptions ({run.exceptions.length})</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Button variant="outline" onClick={download} disabled={run.exceptions.length === 0}>Download CSV</Button>
          <table className="w-full text-sm">
            <thead><tr className="text-left"><th>Order</th><th>Category</th><th>Issue</th><th>Date</th><th>Variance</th><th>Risk</th></tr></thead>
            <tbody>
              {run.exceptions.map((x) => (
                <tr key={x.id} className="border-t">
                  <td>{x.orderId}</td><td>{x.category}</td><td>{x.issueType}</td><td>{x.orderDate}</td><td>{formatCents(x.varianceCents)}</td><td>{x.riskLevel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
