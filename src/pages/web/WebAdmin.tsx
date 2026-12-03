import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, ApiError } from "@/lib/webApi";
import { useSeoMeta } from "@/lib/seo";

type AdminUser = { id: string; email: string; name: string; role: string; plan: string; plan_status: string; created_at: string; run_count: number };

export function WebAdmin() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  useSeoMeta({ title: "Admin | Fincile", description: "Fincile admin.", path: "/admin", noindex: true });

  const [error, setError] = useState("");

  useEffect(() => {
    api<{ users: AdminUser[] }>("/api/admin/users")
      .then((d) => setUsers(d.users))
      .catch((e) => setError(e instanceof ApiError ? e.message : "Could not load users"));
  }, []);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10">
      <Link to="/app" className="underline">← Dashboard</Link>
      <Card>
        <CardHeader><CardTitle>Website users</CardTitle></CardHeader>
        <CardContent>
          {error && <p role="alert" className="text-red-600">{error}</p>}
          <table className="w-full text-sm">
            <thead><tr className="text-left"><th>Email</th><th>Role</th><th>Plan</th><th>Status</th><th>Runs</th><th>Joined</th></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-t">
                  <td>{u.email}</td><td>{u.role}</td><td>{u.plan}</td><td>{u.plan_status}</td><td>{u.run_count}</td><td>{new Date(u.created_at).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
