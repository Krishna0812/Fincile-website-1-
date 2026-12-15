import { Link } from 'react-router-dom';
import Navbar from './Navbar';
import Footer from './Footer';

export const UPDATED = '7 December 2026';

/** Shared frame for the privacy and terms pages: one readable column, a section list, the date. */
export default function LegalPage({ title, intro, sections }: { title: string; intro: string; sections: { id: string; h: string; body: React.ReactNode }[] }) {
  return (
    <div className="min-h-screen">
      <Navbar />
      <main id="main" className="wrap py-14 md:py-20">
        <article className="mx-auto max-w-[720px]">
          <h1 className="display text-[2.75rem] font-semibold leading-tight tracking-[-0.04em] md:text-[3.75rem]">{title}</h1>
          <p className="mt-3 text-sm text-muted-foreground">Last updated {UPDATED}</p>
          <p className="mt-6 text-lg text-muted-foreground">{intro}</p>
          <nav aria-label="On this page" className="panel mt-8 p-5">
            <ol className="grid gap-1.5 text-[0.95rem] sm:grid-cols-2">
              {sections.map((s, i) => (
                <li key={s.id}><a className="link" href={`#${s.id}`}>{i + 1}. {s.h}</a></li>
              ))}
            </ol>
          </nav>
          {sections.map((s, i) => (
            <section key={s.id} id={s.id} className="mt-12">
              <h2 className="display text-[1.9rem] font-semibold tracking-[-0.03em]">{i + 1}. {s.h}</h2>
              <div className="mt-4 grid gap-4 leading-relaxed text-muted-foreground [&_li]:ml-5 [&_li]:list-disc [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:grid [&_ul]:gap-2">{s.body}</div>
            </section>
          ))}
          <p className="mt-14 border-t border-border pt-6 text-sm text-muted-foreground">
            Questions? Email <a className="link" href="mailto:support@getfincile.com">support@getfincile.com</a>. See also the{' '}
            {title.startsWith('Privacy') ? <Link className="link" to="/terms">Terms of service</Link> : <Link className="link" to="/privacy">Privacy policy</Link>}.
          </p>
        </article>
      </main>
      <Footer />
    </div>
  );
}
