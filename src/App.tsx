import { Suspense, useEffect, useState } from "react";
import { lazyWithRetry } from "./utils/lazyWithRetry";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";

import BackToTop from "./components/BackToTop";
import OfflineIndicator from "./components/OfflineIndicator";
import MobileAppNav from "./components/MobileAppNav";
import LiveQueryRefresh from "./components/LiveQueryRefresh";
import RouteErrorBoundary from "./components/RouteErrorBoundary";
import WorshipLoader from "./components/WorshipLoader";

const Index = lazyWithRetry(() => import("./pages/Index"), "Index");
const Register = lazyWithRetry(() => import("./pages/Register"), "Register");
const AdminAuth = lazyWithRetry(() => import("./pages/AdminAuth"), "AdminAuth");
const ChurchAdminDashboard = lazyWithRetry(() => import("./pages/ChurchAdminDashboard"), "ChurchAdminDashboard");
const SuperAdminDashboard = lazyWithRetry(() => import("./pages/SuperAdminDashboard"), "SuperAdminDashboard");
const NotFound = lazyWithRetry(() => import("./pages/NotFound"), "NotFound");
const LiveStream = lazyWithRetry(() => import("./pages/LiveStream"), "LiveStream");
const QrScanner = lazyWithRetry(() => import("./pages/QrScanner"), "QrScanner");
const Donate = lazyWithRetry(() => import("./pages/Donate"), "Donate");
const Resources = lazyWithRetry(() => import("./pages/Resources"), "Resources");
const Shop = lazyWithRetry(() => import("./pages/Shop"), "Shop");
const ShareTestimony = lazyWithRetry(() => import("./pages/ShareTestimony"), "ShareTestimony");
const VerifyEmail = lazyWithRetry(() => import("./pages/VerifyEmail"), "VerifyEmail");

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      gcTime: 5 * 60 * 1000,
      refetchOnWindowFocus: true,
      refetchOnReconnect: "always",
      retry: 1,
    },
  },
});

const App = () => {
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const handleQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener("gmp-quota-exceeded", handleQuotaExceeded);
    return () => window.removeEventListener("gmp-quota-exceeded", handleQuotaExceeded);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        {mapsQuotaExceeded && (
          <div
            role="alert"
            className="sticky top-0 z-50 border-b border-amber-500/40 bg-amber-950/95 px-4 py-2.5 text-xs text-amber-100 backdrop-blur-md"
          >
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
              <span>
                Google Maps demo key quota or authorization limit reached. You can still type your residential address manually.{" "}
                <a
                  href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-gold underline hover:text-gold-light"
                >
                  View quota guidance
                </a>
              </span>
              <button
                type="button"
                onClick={() => setMapsQuotaExceeded(false)}
                className="shrink-0 rounded-md border border-amber-400/40 px-2 py-0.5 text-[11px] font-semibold hover:bg-amber-900"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}
        <BackToTop />
        <OfflineIndicator />
        <LiveQueryRefresh />
        <BrowserRouter>
          <RouteErrorBoundary>
            <Suspense
              fallback={
                <div className="grid min-h-dvh place-items-center bg-background">
                  <WorshipLoader size="md" srLabel="Loading page" />
                </div>
              }
            >
              <Routes>
                <Route path="/" element={<Index />} />
                <Route path="/live" element={<LiveStream />} />
                <Route path="/donate" element={<Donate />} />
                <Route path="/resources" element={<Resources />} />
                <Route path="/shop" element={<Shop />} />
                <Route path="/admin/scanner" element={<QrScanner />} />
                <Route path="/register" element={<Register />} />
                <Route path="/online-attendance" element={<Register defaultTab="online" />} />
                <Route path="/register/online-attendance" element={<Register defaultTab="online" />} />
                <Route path="/share-testimony" element={<ShareTestimony />} />
                <Route path="/admin" element={<AdminAuth />} />
                <Route path="/church-admin" element={<ChurchAdminDashboard />} />
                <Route path="/super-admin" element={<SuperAdminDashboard />} />
                <Route path="/verify-email" element={<VerifyEmail />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
            <MobileAppNav />
          </RouteErrorBoundary>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
};

export default App;
