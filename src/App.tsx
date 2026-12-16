import { PageErrorBoundary, PageLoading } from "./components/RouteStates";
import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Index from "./pages/Index.tsx";
import { CLOSECHASE_LAUNCHED } from "./lib/site";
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
const Roadmap = lazy(() => import("./pages/Roadmap.tsx"));
const NotFound = lazy(() => import("./pages/NotFound.tsx"));
const SecurityPage = lazy(() => import("./pages/SecurityPage.tsx"));
const CloseChaseLanding = lazy(() => import("./pages/CloseChaseLanding.tsx"));
const Pricing = lazy(() => import("./pages/Pricing.tsx"));
const Privacy = lazy(() => import("./pages/Privacy.tsx"));
const Terms = lazy(() => import("./pages/Terms.tsx"));
const WebAuth = lazy(() => import("./pages/web/WebAuth.tsx").then((m) => ({ default: m.WebAuth })));
const WebDashboard = lazy(() => import("./pages/web/WebDashboard.tsx").then((m) => ({ default: m.WebDashboard })));
const Overview = lazy(() => import("./pages/web/Overview.tsx").then((m) => ({ default: m.Overview })));
const AppPricing = lazy(() => import("./pages/web/AppPricing.tsx").then((m) => ({ default: m.AppPricing })));
const WebRun = lazy(() => import("./pages/web/WebRun.tsx").then((m) => ({ default: m.WebRun })));
const CcHome = lazy(() => import("./pages/web/CloseChase.tsx").then((m) => ({ default: m.CcHome })));
const CcClient = lazy(() => import("./pages/web/CloseChase.tsx").then((m) => ({ default: m.CcClient })));
const CcCycle = lazy(() => import("./pages/web/CloseChase.tsx").then((m) => ({ default: m.CcCycle })));
const CcReports = lazy(() => import("./pages/web/CloseChase.tsx").then((m) => ({ default: m.CcReports })));
const BillingPage = lazy(() => import("./pages/web/Account.tsx").then((m) => ({ default: m.BillingPage })));
const TeamPage = lazy(() => import("./pages/web/Account.tsx").then((m) => ({ default: m.TeamPage })));
const UploadPage = lazy(() => import("./pages/web/Public.tsx").then((m) => ({ default: m.UploadPage })));
const ResetPage = lazy(() => import("./pages/web/Public.tsx").then((m) => ({ default: m.ResetPage })));
const JoinPage = lazy(() => import("./pages/web/Public.tsx").then((m) => ({ default: m.JoinPage })));
const VerifyPage = lazy(() => import("./pages/web/Public.tsx").then((m) => ({ default: m.VerifyPage })));
const WebAdmin = lazy(() => import("./pages/web/WebAdmin.tsx").then((m) => ({ default: m.WebAdmin })));

const App = () => (
  <BrowserRouter>
        <PageErrorBoundary>
        <Suspense fallback={<PageLoading />}>
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/about" element={<About />} />
          <Route path="/payments" element={<Index />} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/security" element={<SecurityPage />} />
          <Route path="/roadmap" element={<Roadmap />} />
          {CLOSECHASE_LAUNCHED && <Route path="/tieout" element={<CloseChaseLanding />} />}
          {CLOSECHASE_LAUNCHED && <Route path="/closechase" element={<Navigate to="/tieout" replace />} />}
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
          <Route path="/app/dashboard" element={<Overview />} />
          <Route path="/app/pricing" element={<AppPricing />} />
          <Route path="/app/runs/:id" element={<WebRun />} />
          <Route path="/app/closechase" element={<CcHome />} />
          <Route path="/app/closechase/clients/:id" element={<CcClient />} />
          <Route path="/app/closechase/cycles/:id" element={<CcCycle />} />
          <Route path="/app/closechase/reports" element={<CcReports />} />
          <Route path="/app/billing" element={<BillingPage />} />
          <Route path="/app/team" element={<TeamPage />} />
          <Route path="/upload/:token" element={<UploadPage />} />
          <Route path="/reset" element={<ResetPage />} />
          <Route path="/join" element={<JoinPage />} />
          <Route path="/verify" element={<VerifyPage />} />
          <Route path="/admin" element={<WebAdmin />} />
          {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
        </PageErrorBoundary>
  </BrowserRouter>
);

export default App;
