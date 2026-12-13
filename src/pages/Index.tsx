import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useSeoMeta } from '@/lib/seo';
import Navbar from '@/components/Navbar';
import Hero from '@/components/Hero';
import WhyMatters from '@/components/WhyMatters';
import WhatWeDetect from '@/components/WhatWeDetect';
import BusinessOutcomes from '@/components/BusinessOutcomes';
import HowItWorks from '@/components/HowItWorks';
import ComingSoon from '@/components/ComingSoon';
import EarlyAccess from '@/components/EarlyAccess';
import Security from '@/components/Security';
import BestFit from '@/components/BestFit';
import Contact from '@/components/Contact';
import Footer from '@/components/Footer';
import FAQ from '@/components/FAQ';
import { useReveal } from '@/hooks/use-animations';

export default function Index() {
  const location = useLocation();
  useReveal();

  useSeoMeta({
    title: 'Fincile – Shopify Payout Reconciliation Tool',
    description: 'Find Shopify orders marked paid with no matching payment. Fincile checks Stripe, PayPal and payout CSVs for missing payments, duplicate charges and refund gaps.',
    path: '/',
    ogTitle: 'Fincile – Find Your Shopify Payout Mismatches',
    ogDescription: 'Shopify payouts never match your bank? Fincile checks Shopify orders against Shopify Payments, PayPal, Stripe and 8 more gateways at once, and shows every missing payment and duplicate charge.',
  });

  useEffect(() => {
    if (!location.hash) return;
    const id = location.hash.replace('#', '');
    // Wait a tick for all sections to mount before scrolling.
    requestAnimationFrame(() => {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    });
  }, [location]);

  return (
    <div className="min-h-screen">
      <Navbar />
      <main id="main">
        <Hero />
        <WhyMatters />
        <WhatWeDetect />
        <BusinessOutcomes />
        <HowItWorks />
        <ComingSoon />
        <EarlyAccess />
        <Security />
        <BestFit />
        <Contact />
        <FAQ />
      </main>
      <Footer />
    </div>
  );
}
