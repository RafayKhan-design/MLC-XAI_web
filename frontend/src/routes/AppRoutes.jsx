import { Suspense, lazy, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { PublicLayout } from '../components/layout/PublicLayout';
import { WorkspaceLayout } from '../components/layout/WorkspaceLayout';
import { ProtectedRoute } from './ProtectedRoute';

import { HomeLandingPage } from '../pages/HomeLandingPage';
import { LoginPage } from '../pages/LoginPage';
import { SignupPage } from '../pages/SignupPage';

const PlatformPage = lazy(() =>
  import('../pages/PlatformPage').then((m) => ({ default: m.PlatformPage }))
);
const ExplainabilityPage = lazy(() =>
  import('../pages/ExplainabilityPage').then((m) => ({ default: m.ExplainabilityPage }))
);
const ResearchPage = lazy(() =>
  import('../pages/ResearchPage').then((m) => ({ default: m.ResearchPage }))
);
const LearnPage = lazy(() =>
  import('../pages/LearnPage').then((m) => ({ default: m.LearnPage }))
);
const AboutPage = lazy(() =>
  import('../pages/AboutPage').then((m) => ({ default: m.AboutPage }))
);
const WorkspaceHomePage = lazy(() =>
  import('../pages/WorkspaceHomePage').then((m) => ({ default: m.WorkspaceHomePage }))
);
const AnalyticsPage = lazy(() =>
  import('../pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage }))
);
const ClassificationPage = lazy(() =>
  import('../pages/ClassificationPage').then((m) => ({ default: m.ClassificationPage }))
);
const BatchClassificationPage = lazy(() =>
  import('../pages/BatchClassificationPage').then((m) => ({
    default: m.BatchClassificationPage,
  }))
);
const HistoryPage = lazy(() =>
  import('../pages/HistoryPage').then((m) => ({ default: m.HistoryPage }))
);
const ExplainabilityWorkspacePage = lazy(() =>
  import('../pages/ExplainabilityWorkspacePage').then((m) => ({
    default: m.ExplainabilityWorkspacePage,
  }))
);
const ModelPerformancePage = lazy(() =>
  import('../pages/ModelPerformancePage').then((m) => ({
    default: m.ModelPerformancePage,
  }))
);
const ProfilePage = lazy(() =>
  import('../pages/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const NotFoundPage = lazy(() =>
  import('../pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage }))
);

function RouteFallback() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--accent)]" />
    </div>
  );
}

function ScrollHandler() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const target = document.querySelector(hash);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' });
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

export function AppRoutes() {
  return (
    <>
      <ScrollHandler />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          {/* Public Pages */}
          <Route element={<PublicLayout />}>
            <Route path="/" element={<HomeLandingPage />} />
            <Route path="/platform" element={<PlatformPage />} />
            <Route path="/explainability" element={<ExplainabilityPage />} />
            <Route path="/research" element={<ResearchPage />} />
            <Route path="/learn" element={<LearnPage />} />
            <Route path="/documentation" element={<Navigate to="/learn" replace />} />
            <Route path="/about" element={<AboutPage />} />
          </Route>

          {/* Auth Pages */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/register" element={<Navigate to="/signup" replace />} />
          <Route path="/auth/login" element={<Navigate to="/login" replace />} />
          <Route path="/auth/signup" element={<Navigate to="/signup" replace />} />

          {/* Protected Workspace Pages */}
          <Route
            element={
              <ProtectedRoute>
                <WorkspaceLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/home" element={<WorkspaceHomePage />} />
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/dashboard" element={<Navigate to="/analytics" replace />} />
            <Route path="/classify" element={<ClassificationPage />} />
            <Route path="/batch" element={<BatchClassificationPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route
              path="/explain"
              element={
                <ProtectedRoute requireResearcher>
                  <ExplainabilityWorkspacePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/performance"
              element={
                <ProtectedRoute requireResearcher>
                  <ModelPerformancePage />
                </ProtectedRoute>
              }
            />
            <Route path="/profile" element={<ProfilePage />} />
          </Route>

          {/* Fallback */}
          <Route element={<PublicLayout />}>
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </Suspense>
    </>
  );
}
