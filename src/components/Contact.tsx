import { useState } from 'react';
import { ArrowRight, Loader2 } from 'lucide-react';

type Status = 'idle' | 'sending' | 'success' | 'error';
const empty = { name: '', email: '', store: '', volume: '', gateway: '', message: '' };
const volumes = ['Under 100', '100 to 500', '500 to 2,000', '2,000 and above'];
const gateways = ['Stripe', 'PayPal', 'Shopify Payments', 'Square', 'Authorize.net', 'Braintree', 'Klarna', 'Afterpay', 'Razorpay', 'Multiple gateways', 'Other'];
const FALLBACK = 'We could not send this right now. Please email support@getfincile.com directly.';

function Field({ id, label, error, optional, children }: { id: string; label: string; error?: string; optional?: boolean; children: React.ReactNode }) {
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        {label} {optional && <span className="font-normal text-muted-foreground">(optional)</span>}
      </label>
      {children}
      {error && <p id={`${id}-err`} className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

export default function Contact() {
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<Status>('idle');
  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    if (errors[k]) setErrors((x) => ({ ...x, [k]: '' }));
  };

  const validate = () => {
    const e: Record<string, string> = {};
    if (!form.name.trim()) e.name = 'Please enter your name.';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email)) e.email = 'Please enter a valid email.';
    if (form.store && !/^https?:\/\/\S+\.\S+/.test(form.store)) e.store = 'Use a full URL, starting with https://';
    if (!form.volume) e.volume = 'Please choose a range.';
    if (!form.gateway) e.gateway = 'Please choose a gateway.';
    return e;
  };

  const submit = async (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    const first = Object.keys(e).find((k) => e[k]);
    if (first) return document.getElementById(`c-${first}`)?.focus();
    setStatus('sending');
    try {
      const res = await fetch('/api/send-audit-request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      if (!res.ok) throw new Error();
      setStatus('success');
      setForm(empty);
    } catch {
      setStatus('error');
    }
  };

  const attrs = (k: keyof typeof empty) => ({
    id: `c-${k}`,
    name: k,
    value: form[k],
    onChange: set(k),
    'aria-invalid': errors[k] ? true : undefined,
    'aria-describedby': errors[k] ? `c-${k}-err` : undefined,
  });

  return (
    <section id="contact" className="bg-secondary py-24 md:py-32">
      <div className="wrap grid items-start gap-12 lg:grid-cols-[1fr_1.05fr] lg:gap-[72px]">
        <div data-reveal>
          <h2 className="display text-[2.5rem] font-semibold leading-[1.06] md:text-[3.6rem]">Prefer we run the audit for you?</h2>
          <p className="mt-4 text-muted-foreground">Send your store details and we'll confirm the fit, then run the first audit with you. Most people start on their own with the free audit above.</p>
          <ol className="my-9 grid gap-5 [counter-reset:s]">
            {['Send us your contact details and store context.', 'We confirm scope and send a secure upload link for your files.', 'Your audit report arrives within 24 hours of receiving your data.'].map((t) => (
              <li key={t} className="grid grid-cols-[32px_1fr] gap-3.5 text-muted-foreground [counter-increment:s] before:grid before:h-8 before:w-8 before:place-items-center before:rounded-full before:border before:border-input before:font-mono before:text-sm before:text-foreground before:content-[counter(s)]">
                {t}
              </li>
            ))}
          </ol>
          <a href="mailto:support@getfincile.com" className="link text-lg font-medium">support@getfincile.com</a>
        </div>

        <form onSubmit={submit} noValidate className="panel grid gap-5 p-6 md:p-9" data-reveal>
          <div className="grid gap-5 md:grid-cols-2">
            <Field id="c-name" label="Name" error={errors.name}><input className="field-input" type="text" autoComplete="name" {...attrs('name')} /></Field>
            <Field id="c-email" label="Business email" error={errors.email}><input className="field-input" type="email" autoComplete="email" {...attrs('email')} /></Field>
          </div>
          <Field id="c-store" label="Shopify store URL" optional error={errors.store}>
            <input className="field-input" type="url" placeholder="https://yourstore.com" autoComplete="url" {...attrs('store')} />
          </Field>
          <div className="grid gap-5 md:grid-cols-2">
            <Field id="c-volume" label="Monthly order volume" error={errors.volume}>
              <select className="field-input" {...attrs('volume')}>
                <option value="">Select</option>
                {volumes.map((v) => <option key={v}>{v}</option>)}
              </select>
            </Field>
            <Field id="c-gateway" label="Primary payment gateway" error={errors.gateway}>
              <select className="field-input" {...attrs('gateway')}>
                <option value="">Select</option>
                {gateways.map((v) => <option key={v}>{v}</option>)}
              </select>
            </Field>
          </div>
          <Field id="c-message" label="Anything we should know?" optional>
            <textarea className="field-input h-24 resize-y py-3" {...attrs('message')} />
          </Field>
          <div role="status" aria-live="polite">
            {status === 'success' && <p className="rounded-lg bg-accent px-3.5 py-3 text-sm text-accent-foreground">Thanks. We have your request and will reply to the email you gave.</p>}
            {status === 'error' && <p className="rounded-lg bg-destructive/10 px-3.5 py-3 text-sm text-destructive">{FALLBACK}</p>}
          </div>
          <button type="submit" className="btn btn-primary w-full" disabled={status === 'sending'} aria-busy={status === 'sending'}>
            {status === 'sending' ? <><Loader2 size={18} className="animate-spin" aria-hidden="true" />Sending</> : <>Request an audit <ArrowRight size={18} className="arrow" aria-hidden="true" /></>}
          </button>
        </form>
      </div>
    </section>
  );
}
