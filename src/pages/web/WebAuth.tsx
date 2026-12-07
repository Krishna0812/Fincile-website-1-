import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, ApiError } from "@/lib/webApi";
import { useSeoMeta } from "@/lib/seo";

export function WebAuth({ mode }: { mode: "login" | "signup" }) {
  const navigate = useNavigate();
  useSeoMeta({ title: "Account | Fincile", description: "Log in or create a Fincile account.", path: "/login", noindex: true });

  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      await api(`/api/auth/${mode}`, {
        method: "POST",
        body: JSON.stringify({
          email: form.get("email"),
          password: form.get("password"),
          name: form.get("name") || "",
        }),
      });
      navigate("/app");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <Card>
        <CardHeader>
          <CardTitle>{mode === "login" ? "Log in to Fincile" : "Create your Fincile account"}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            {mode === "signup" && (
              <div className="space-y-1">
                <Label htmlFor="name">Name</Label>
                <Input id="name" name="name" autoComplete="name" maxLength={120} />
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor="email">Email</Label>
              <Input id="email" name="email" type="email" autoComplete="email" required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                name="password"
                type="password"
                required
                minLength={10}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
              />
            </div>
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            <Button type="submit" className="w-full" disabled={busy}>
              {mode === "login" ? "Log in" : "Create account"}
            </Button>
          </form>
          <p className="mt-4 text-sm">
            {mode === "login" ? (
              <>No account? <Link to="/signup" className="underline">Sign up</Link></>
            ) : (
              <>Already have an account? <Link to="/login" className="underline">Log in</Link></>
            )}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
