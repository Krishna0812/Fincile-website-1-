import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import ComingSoon from '@/components/ComingSoon';
import { useSeoMeta } from '@/lib/seo';

// Unreleased features live here, off the home page, so the buying path only shows what works today.
export default function Roadmap() {
  useSeoMeta({
    title: 'Roadmap | Fincile',
    description: 'What Fincile is building next: chargeback defense, gateway fee audits, duplicate interception and more. None of this is in the live product yet.',
    path: '/roadmap',
  });
  return (
    <div className="min-h-screen">
      <Navbar />
      <main id="main">
        <ComingSoon />
      </main>
      <Footer />
    </div>
  );
}
