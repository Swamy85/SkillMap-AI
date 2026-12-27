import { LoaderCircle } from "lucide-react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./hooks/useAuth";
import { getSafeRedirect } from "./utils/safeRedirect";
import AnalysisMode from "./pages/AnalysisMode";
import AnalysisDetails from "./pages/AnalysisDetails";
import HistoryPage from "./pages/HistoryPage";
import HomePage from "./pages/HomePage";
import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/LoginPage";
import Processing from "./pages/Processing";
import ProfilePage from "./pages/ProfilePage";
import RegisterPage from "./pages/RegisterPage";
import SkillMapDashboard from "./pages/SkillMapDashboard";
import "./styles/auth.css";

function AuthLoadingScreen() {
  return (
    <main className="auth-loading" role="status" aria-live="polite">
      <LoaderCircle className="auth-spinner" size={28} aria-hidden="true" />
      <p>Checking your session…</p>
    </main>
  );
}

function RequireAuth({ children }) {
  const { initializing, isAuthenticated } = useAuth();
  const location = useLocation();

  if (initializing) return <AuthLoadingScreen />;
  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }
  return children;
}

function PublicOnly({ children }) {
  const { initializing, isAuthenticated } = useAuth();
  const location = useLocation();

  if (initializing) return <AuthLoadingScreen />;
  if (isAuthenticated) {
    return <Navigate to={getSafeRedirect(location.state?.from)} replace />;
  }
  return children;
}

function RootRoute() {
  const { initializing, isAuthenticated } = useAuth();

  if (initializing) return <AuthLoadingScreen />;
  if (isAuthenticated) return <Navigate to="/home" replace />;
  return <LandingPage />;
}

export default function App() {
  const location = useLocation();
  const pathname = location.pathname.replace(/\/+$/, "") || "/";

  if (pathname === "/login") {
    return (
      <PublicOnly>
        <LoginPage />
      </PublicOnly>
    );
  }
  if (pathname === "/register") {
    return (
      <PublicOnly>
        <RegisterPage />
      </PublicOnly>
    );
  }
  if (pathname === "/home") {
    return (
      <RequireAuth>
        <HomePage />
      </RequireAuth>
    );
  }
  if (pathname === "/history") {
    return (
      <RequireAuth>
        <HistoryPage />
      </RequireAuth>
    );
  }
  if (pathname === "/profile") {
    return (
      <RequireAuth>
        <ProfilePage />
      </RequireAuth>
    );
  }
  if (pathname === "/analyze") {
    return (
      <RequireAuth>
        <AnalysisMode />
      </RequireAuth>
    );
  }
  if (pathname === "/analyze/details") {
    return (
      <RequireAuth>
        <AnalysisDetails />
      </RequireAuth>
    );
  }
  if (pathname === "/analyze/processing") {
    return (
      <RequireAuth>
        <Processing />
      </RequireAuth>
    );
  }
  if (pathname === "/analyze/results") {
    return (
      <RequireAuth>
        <SkillMapDashboard />
      </RequireAuth>
    );
  }
  if (/^\/analyze\/results\/[^/]+$/.test(pathname)) {
    return (
      <RequireAuth>
        <SkillMapDashboard key={pathname} />
      </RequireAuth>
    );
  }
  if (pathname.startsWith("/analyze/")) return <Navigate to="/analyze" replace />;
  return <RootRoute />;
}
