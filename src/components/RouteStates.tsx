import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { RotateCw } from 'lucide-react';

/** Shown while a page's code loads. Mirrors the page frame so nothing jumps when it arrives. */
export function PageLoading() {
  return (
    <div className="min-h-screen" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading the page</span>
      <div className="wrap flex h-16 items-center gap-6" aria-hidden="true">
        <div className="skeleton h-6 w-28" />
        <div className="ml-auto skeleton h-10 w-36 rounded-full" />
      </div>
      <div className="wrap pt-16 md:pt-24" aria-hidden="true">
        <div className="skeleton h-4 w-48" />
        <div className="skeleton mt-6 h-12 w-full max-w-[640px]" />
        <div className="skeleton mt-3 h-12 w-3/4 max-w-[480px]" />
        <div className="skeleton mt-8 h-5 w-full max-w-[520px]" />
        <div className="skeleton mt-2.5 h-5 w-2/3 max-w-[420px]" />
      </div>
    </div>
  );
}

/** Catches render errors and failed code downloads (for example after a deploy), and offers a way out. */
export class PageErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn('Page failed to render', error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main id="main" className="wrap grid min-h-screen place-items-center py-24">
        <div className="max-w-[560px] text-center" role="alert">
          <p className="kicker">Something went wrong</p>
          <h1 className="display mt-5 text-[2.75rem] md:text-[3.5rem]">This page didn't load.</h1>
          <p className="mt-4 text-muted-foreground">
            It may be a weak connection or a new version of the site. Try again, and if it keeps happening, email{' '}
            <a className="link" href="mailto:support@getfincile.com">support@getfincile.com</a>.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
              <RotateCw size={17} aria-hidden="true" /> Try again
            </button>
            <Link to="/" className="btn btn-ghost" onClick={() => this.setState({ failed: false })}>Go to the home page</Link>
          </div>
        </div>
      </main>
    );
  }
}
