import { useState } from "react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

const PLANS = [
  { id: "starter", name: "Starter" },
  { id: "growth", name: "Growth" },
  { id: "scale", name: "Scale" },
] as const;

const Pricing = () => {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const buy = async (plan: string) => {
    setError("");
    setBusy(plan);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan, email }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error ?? "Checkout failed.");
      window.location.href = out.url;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Checkout failed.");
      setBusy(null);
    }
  };

  return (
    <>
      <Navbar />
      <main className="mx-auto max-w-3xl px-6 py-24">
        <h1 className="text-3xl font-semibold">Choose a plan</h1>
        <p className="mt-2 text-muted-foreground">Price and trial terms show at checkout.</p>
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@company.com"
          aria-label="Email"
          className="mt-8 w-full rounded-md border px-3 py-2"
        />
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {PLANS.map((p) => (
            <button
              key={p.id}
              disabled={busy !== null}
              onClick={() => buy(p.id)}
              className="rounded-md border px-4 py-6 text-left font-medium hover:bg-accent disabled:opacity-50"
            >
              {busy === p.id ? "Redirecting…" : p.name}
            </button>
          ))}
        </div>
        {error && <p role="alert" className="mt-4 text-sm text-red-600">{error}</p>}
      </main>
      <Footer />
    </>
  );
};

export default Pricing;
