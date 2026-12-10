import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import Index from "./pages/Index.tsx";
const About = lazy(() => import("./pages/About.tsx"));
const Blog = lazy(() => import("./pages/Blog.tsx"));
const BlogGhostOrders = lazy(() => import("./pages/BlogGhostOrders.tsx"));
const BlogStripeShopify = lazy(() => import("./pages/BlogStripeShopify.tsx"));
const BlogPayoutDiscrepancy = lazy(() => import("./pages/BlogPayoutDiscrepancy.tsx"));
const BlogFincileVsA2X = lazy(() => import("./pages/BlogFincileVsA2X.tsx"));
const BlogFincileVsSynder = lazy(() => import("./pages/BlogFincileVsSynder.tsx"));
const BlogDuplicateChargesStripe = lazy(() => import("./pages/BlogDuplicateChargesStripe.tsx"));
const BlogRefundNotInStripe = lazy(() => import("./pages/BlogRefundNotInStripe.tsx"));
const BlogPayPalReconciliation = lazy(() => import("./pages/BlogPayPalReconciliation.tsx"));
const BlogBNPLReconciliation = lazy(() => import("./pages/BlogBNPLReconciliation.tsx"));
const BlogPost = lazy(() => import("./pages/BlogPost.tsx"));
const NotFound = lazy(() => import("./pages/NotFound.tsx"));
const Pricing = lazy(() => import("./pages/Pricing.tsx"));
const Privacy = lazy(() => import("./pages/Privacy.tsx"));
const Terms = lazy(() => import("./pages/Terms.tsx"));
const WebAuth = lazy(() => import("./pages/web/WebAuth.tsx").then((m) => ({ default: m.WebAuth })));
const WebDashboard = lazy(() => import("./pages/web/WebDashboard.tsx").then((m) => ({ default: m.WebDashboard })));
const WebRun = lazy(() => import("./pages/web/WebRun.tsx").then((m) => ({ default: m.WebRun })));
const CcHome = lazy(() => import("./pages/web/CloseChase.tsx").then((m) => ({ default: m.CcHome })));
const CcClient = lazy(() => import("./pages/web/CloseChase.tsx").then((m) => ({ default: m.CcClient })));
const CcCycle = lazy(() => import("./pages/web/CloseChase.tsx").then((m) => ({ default: m.CcCycle })));
const WebAdmin = lazy(() => import("./pages/web/WebAdmin.tsx").then((m) => ({ default: m.WebAdmin })));

const App = () => (
  <BrowserRouter>
        <Suspense fallback={<div className="min-h-screen" />}>
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/about" element={<About />} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/blog" element={<Blog />} />
          <Route path="/blog/ghost-orders-shopify" element={<BlogGhostOrders />} />
          <Route path="/blog/shopify-stripe-reconciliation" element={<BlogStripeShopify />} />
          <Route path="/blog/shopify-payout-discrepancy" element={<BlogPayoutDiscrepancy />} />
          <Route path="/blog/fincile-vs-a2x" element={<BlogFincileVsA2X />} />
          <Route path="/blog/fincile-vs-synder" element={<BlogFincileVsSynder />} />
          <Route path="/blog/shopify-duplicate-charge-stripe" element={<BlogDuplicateChargesStripe />} />
          <Route path="/blog/shopify-refund-not-in-stripe" element={<BlogRefundNotInStripe />} />
          <Route path="/blog/shopify-paypal-reconciliation" element={<BlogPayPalReconciliation />} />
          <Route path="/blog/shopify-bnpl-reconciliation" element={<BlogBNPLReconciliation />} />
          <Route path="/blog/:slug" element={<BlogPost />} />
          <Route path="/login" element={<WebAuth mode="login" />} />
          <Route path="/signup" element={<WebAuth mode="signup" />} />
          <Route path="/app" element={<WebDashboard />} />
          <Route path="/app/runs/:id" element={<WebRun />} />
          <Route path="/app/closechase" element={<CcHome />} />
          <Route path="/app/closechase/clients/:id" element={<CcClient />} />
          <Route path="/app/closechase/cycles/:id" element={<CcCycle />} />
          <Route path="/admin" element={<WebAdmin />} />
          {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
  </BrowserRouter>
);

export default App;
