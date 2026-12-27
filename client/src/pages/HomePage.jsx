import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  History,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Mail,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  User
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import Brand from "../components/Brand";
import { useAuth } from "../hooks/useAuth";
import { listAnalysesRequest } from "../services/analysisApi";
import "../styles/home.css";

const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const memberDateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: "long" });
const PROGRESS_RING_RADIUS = 52;
const PROGRESS_RING_CIRCUMFERENCE = 2 * Math.PI * PROGRESS_RING_RADIUS;

const analysisModes = [
  {
    id: "resume",
    title: "Resume Analysis",
    description: "Map your current skills, strengths, and improvement areas from your resume.",
    features: ["Upload your resume", "Get your Skill Map", "Personal learning roadmap"],
    badge: "Recommended",
    cta: "Start resume analysis",
    icon: FileText
  },
  {
    id: "job",
    title: "Job-Based Analysis",
    description: "Compare your resume with a job description to find skill gaps for a specific role.",
    features: ["Upload your resume", "Paste the job description", "Get match and gap analysis"],
    badge: null,
    cta: "Compare with a job",
    icon: Target
  }
];

const heroHighlights = ["Resume analysis", "Job match analysis", "Roadmap tracking"];

function formatDate(value) {
  if (!value) return "Unknown date";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown date" : dateFormatter.format(date);
}

function formatMemberSince(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : memberDateFormatter.format(date);
}

function getInitials(name, email) {
  const source = (name || email || "").trim();
  if (!source) return "?";

  const parts = source.split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? `${parts[0][0]}${parts[parts.length - 1][0]}` : source.slice(0, 2);
  return letters.toUpperCase();
}

function modeLabel(mode) {
  return mode === "job" ? "Job-based" : "Resume";
}

export default function HomePage() {
  const navigate = useNavigate();
  const { user, token, logout, clearSession } = useAuth();

  const [signingOut, setSigningOut] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState({ status: "loading", items: [], error: null });

  const displayName = user?.name?.trim() || user?.email || "there";
  const initials = getInitials(user?.name, user?.email);
  const memberSince = formatMemberSince(user?.createdAt);

  useEffect(() => {
    if (!token) return undefined;

    const controller = new AbortController();
    let active = true;

    listAnalysesRequest({ token, signal: controller.signal })
      .then((data) => {
        if (!active) return;
        setState({ status: "ready", items: Array.isArray(data.items) ? data.items : [], error: null });
      })
      .catch((error) => {
        if (!active || error?.name === "AbortError") return;
        if (error?.status === 401) {
          clearSession();
          return;
        }
        setState({
          status: "error",
          items: [],
          error: {
            message: error?.message || "Could not load your overview. Please try again.",
            retryable: Boolean(error?.retryable)
          }
        });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [token, reloadKey, clearSession]);

  function retryLoad() {
    setState({ status: "loading", items: [], error: null });
    setReloadKey((key) => key + 1);
  }

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    await logout();
    navigate("/", { replace: true });
  }

  const items = state.status === "ready" ? state.items : [];
  const roadmapItems = items.filter((item) => item.hasRoadmap && item.roadmapStepCount > 0);
  const totalSteps = roadmapItems.reduce((sum, item) => sum + (Number(item.roadmapStepCount) || 0), 0);
  const completedSteps = roadmapItems.reduce((sum, item) => sum + (Number(item.roadmapCompletedCount) || 0), 0);
  const overallPercent =
    totalSteps > 0 ? Math.min(100, Math.max(0, Math.round((completedSteps / totalSteps) * 100))) : 0;
  const roadmapsCount = items.filter((item) => item.hasRoadmap).length;
  const recentItems = items.slice(0, 3);
  const ringOffset = PROGRESS_RING_CIRCUMFERENCE * (1 - overallPercent / 100);

  const snapshotNote =
    totalSteps > 0
      ? `${completedSteps} of ${totalSteps} roadmap steps completed.`
      : items.length > 0
        ? "Open a saved analysis to generate or start tracking its roadmap."
        : "Run your first analysis to start building your snapshot.";

  return (
    <main className="home-page">
      <header className="home-header">
        <Link className="home-brand" to="/home" aria-label="Skill Map home">
          <Brand interactive={false} />
        </Link>

        <nav className="home-nav" aria-label="Account navigation">
          <Link className="home-nav-link is-active" to="/home" aria-current="page">
            <LayoutDashboard size={15} aria-hidden="true" />
            Home
          </Link>
          <Link className="home-nav-link" to="/history">
            <History size={15} aria-hidden="true" />
            History
          </Link>
          <Link className="home-nav-link" to="/profile">
            <User size={15} aria-hidden="true" />
            Profile
          </Link>
        </nav>

        <div className="home-header-actions">
          <span className="home-user-chip" title={user?.email || undefined}>
            <span className="home-user-avatar" aria-hidden="true">{initials}</span>
            <span className="home-user-meta">
              <strong>{user?.name || "Your account"}</strong>
              <span>{user?.email}</span>
            </span>
          </span>
          <button className="home-signout-button" type="button" onClick={handleSignOut} disabled={signingOut}>
            {signingOut ? (
              <LoaderCircle className="home-spinner" size={15} aria-hidden="true" />
            ) : (
              <LogOut size={15} aria-hidden="true" />
            )}
            Sign out
          </button>
        </div>
      </header>

      <div className="home-content">
        <section className="home-hero" aria-labelledby="home-heading">
          <div className="home-hero-copy">
            <p className="home-hero-kicker">
              <Sparkles size={14} aria-hidden="true" />
              YOUR SKILL MAP HOME
            </p>
            <h1 id="home-heading">
              Welcome back,
              <br />
              <span>{displayName}.</span>
            </h1>
            <p className="home-hero-description">
              Start a new analysis to map your skills, find the gaps, and turn them into a personalized
              learning roadmap you can track step by step.
            </p>
            <div className="home-hero-actions">
              <Link className="home-primary-link" to="/analyze">
                <RotateCcw size={17} aria-hidden="true" />
                Start new analysis
                <ArrowRight size={18} aria-hidden="true" />
              </Link>
              <Link className="home-secondary-link" to="/history">
                <History size={16} aria-hidden="true" />
                View analysis history
              </Link>
            </div>
            <div className="home-hero-highlights" aria-label="What you can do">
              {heroHighlights.map((highlight) => (
                <span key={highlight}>
                  <CheckCircle2 size={13} aria-hidden="true" />
                  {highlight}
                </span>
              ))}
            </div>
          </div>

          <aside className="home-snapshot" aria-label="Your progress snapshot">
            <div className="home-snapshot-head">
              <span className="home-snapshot-icon" aria-hidden="true">
                <TrendingUp size={16} />
              </span>
              <span className="home-snapshot-title">
                <strong>Progress snapshot</strong>
                <span>Across your saved analyses</span>
              </span>
            </div>

            {state.status === "loading" ? (
              <div className="home-snapshot-state" role="status" aria-live="polite">
                <LoaderCircle className="home-spinner" size={22} aria-hidden="true" />
                <span>Loading your progress…</span>
              </div>
            ) : null}

            {state.status === "error" ? (
              <div className="home-snapshot-state is-error" role="alert">
                <span>{state.error?.message || "Could not load your overview. Please try again."}</span>
                {state.error?.retryable ? (
                  <button className="home-snapshot-retry" type="button" onClick={retryLoad}>
                    <RefreshCw size={13} aria-hidden="true" />
                    Try again
                  </button>
                ) : null}
              </div>
            ) : null}

            {state.status === "ready" ? (
              <>
                <div className="home-snapshot-body">
                  <div
                    className="home-ring-wrap"
                    role="progressbar"
                    aria-label="Overall roadmap progress"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={overallPercent}
                  >
                    <svg className="home-ring" viewBox="0 0 120 120" aria-hidden="true">
                      <circle className="home-ring-track" cx="60" cy="60" r={PROGRESS_RING_RADIUS} />
                      <circle
                        className="home-ring-value"
                        cx="60"
                        cy="60"
                        r={PROGRESS_RING_RADIUS}
                        strokeDasharray={PROGRESS_RING_CIRCUMFERENCE}
                        strokeDashoffset={ringOffset}
                      />
                    </svg>
                    <span className="home-ring-label">
                      <strong>{overallPercent}%</strong>
                      <span>completed</span>
                    </span>
                  </div>

                  <dl className="home-snapshot-stats">
                    <div>
                      <dt>Saved analyses</dt>
                      <dd>{items.length}</dd>
                    </div>
                    <div>
                      <dt>Roadmaps</dt>
                      <dd>{roadmapsCount}</dd>
                    </div>
                    <div>
                      <dt>Steps done</dt>
                      <dd>
                        {completedSteps}
                        <small> / {totalSteps}</small>
                      </dd>
                    </div>
                  </dl>
                </div>
                <p className="home-snapshot-note">{snapshotNote}</p>
              </>
            ) : null}
          </aside>
        </section>

        <section className="home-section" aria-labelledby="home-modes-heading">
          <div className="home-section-head">
            <div>
              <p className="home-section-kicker">NEW ANALYSIS</p>
              <h2 id="home-modes-heading">Choose how you want to map your skills</h2>
            </div>
            <p className="home-section-sub">
              Pick a mode to get started. You can still switch modes before uploading your resume.
            </p>
          </div>

          <div className="home-mode-grid">
            {analysisModes.map((mode) => {
              const Icon = mode.icon;
              return (
                <Link
                  key={mode.id}
                  className={`home-mode-card is-${mode.id}`}
                  to="/analyze"
                  state={{ selectedMode: mode.id }}
                >
                  <span className="home-mode-top">
                    <span className="home-mode-icon" aria-hidden="true">
                      <Icon size={24} />
                    </span>
                    {mode.badge ? <span className="home-mode-badge">{mode.badge}</span> : null}
                  </span>

                  <span className="home-mode-copy">
                    <strong>{mode.title}</strong>
                    <span className="home-mode-desc">{mode.description}</span>
                    <span className="home-mode-features">
                      {mode.features.map((feature) => (
                        <span key={feature}>
                          <CheckCircle2 size={14} aria-hidden="true" />
                          {feature}
                        </span>
                      ))}
                    </span>
                  </span>

                  <span className="home-mode-footer">
                    <span className="home-mode-cta">{mode.cta}</span>
                    <span className="home-mode-go" aria-hidden="true">
                      <ArrowRight size={16} />
                    </span>
                  </span>
                </Link>
              );
            })}
          </div>
        </section>

        <div className="home-lower-grid">
          <section className="home-panel home-recent" aria-labelledby="home-recent-heading">
            <div className="home-panel-head">
              <div>
                <p className="home-section-kicker">YOUR HISTORY</p>
                <h2 id="home-recent-heading">Recent analyses</h2>
              </div>
              <Link className="home-panel-link" to="/history">
                View all <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>

            {state.status === "loading" ? (
              <div className="home-recent-state" role="status" aria-live="polite">
                <span className="home-recent-state-icon" aria-hidden="true">
                  <LoaderCircle className="home-spinner" size={22} />
                </span>
                <strong>Loading your saved analyses…</strong>
                <p>Fetching your Skill Maps and roadmap progress.</p>
              </div>
            ) : null}

            {state.status === "error" ? (
              <div className="home-recent-state is-error" role="alert">
                <span className="home-recent-state-icon" aria-hidden="true">
                  <AlertCircle size={22} />
                </span>
                <strong>We couldn&apos;t load your analyses</strong>
                <p>{state.error?.message || "Please try again."}</p>
                <div className="home-recent-state-actions">
                  {state.error?.retryable ? (
                    <button className="home-retry-button" type="button" onClick={retryLoad}>
                      <RefreshCw size={14} aria-hidden="true" />
                      Try again
                    </button>
                  ) : null}
                  <Link className="home-soft-link" to="/analyze">
                    Start new analysis
                  </Link>
                </div>
              </div>
            ) : null}

            {state.status === "ready" && recentItems.length === 0 ? (
              <div className="home-recent-state is-empty">
                <span className="home-recent-state-icon" aria-hidden="true">
                  <Sparkles size={22} />
                </span>
                <strong>No saved analyses yet</strong>
                <p>Run your first resume or job-based analysis and it will appear here with its roadmap.</p>
                <div className="home-recent-state-actions">
                  <Link className="home-small-cta" to="/analyze">
                    Start an analysis <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
              </div>
            ) : null}

            {state.status === "ready" && recentItems.length > 0 ? (
              <ul className="home-recent-list" aria-label="Recent saved analyses">
                {recentItems.map((item) => {
                  const ModeIcon = item.mode === "job" ? Target : FileText;
                  const modeClass = item.mode === "job" ? "is-job" : "is-resume";
                  const total = Number(item.roadmapStepCount) || 0;
                  const completed = Number.isInteger(item.roadmapCompletedCount) ? item.roadmapCompletedCount : 0;
                  const percent = Number.isInteger(item.roadmapProgressPercent) ? item.roadmapProgressPercent : 0;
                  const showProgress = item.hasRoadmap && total > 0;

                  return (
                    <li key={item.id}>
                      <Link className="home-recent-item" to={`/analyze/results/${item.id}`}>
                        <span className={`home-recent-icon ${modeClass}`} aria-hidden="true">
                          <ModeIcon size={18} />
                        </span>
                        <span className="home-recent-main">
                          <span className="home-recent-title-row">
                            <strong>{item.fileName || "Resume analysis"}</strong>
                            <span className={`home-recent-badge ${modeClass}`}>{modeLabel(item.mode)}</span>
                          </span>
                          <span className="home-recent-meta">
                            {item.targetRole ? (
                              <span>
                                <Target size={12} aria-hidden="true" />
                                {item.targetRole}
                              </span>
                            ) : null}
                            <span>
                              <Clock size={12} aria-hidden="true" />
                              {formatDate(item.createdAt)}
                            </span>
                            <span>
                              {item.skillCount} skill{item.skillCount === 1 ? "" : "s"}
                            </span>
                          </span>
                          {showProgress ? (
                            <span className="home-recent-progress">
                              <span className="home-recent-track">
                                <span style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} />
                              </span>
                              <span className="home-recent-progress-label">
                                {completed}/{total} steps · {percent}%
                              </span>
                            </span>
                          ) : (
                            <span className="home-recent-roadmap-state">
                              {item.hasRoadmap ? "Roadmap ready" : "Roadmap not generated yet"}
                            </span>
                          )}
                        </span>
                        <ArrowRight className="home-recent-arrow" size={17} aria-hidden="true" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </section>

          <aside className="home-panel home-account" aria-labelledby="home-account-heading">
            <div className="home-panel-head">
              <div>
                <p className="home-section-kicker">ACCOUNT</p>
                <h2 id="home-account-heading">Your space</h2>
              </div>
            </div>

            <div className="home-account-identity">
              <span className="home-account-avatar" aria-hidden="true">{initials}</span>
              <div className="home-account-info">
                <strong>{user?.name || "Your account"}</strong>
                <span>
                  <Mail size={13} aria-hidden="true" />
                  {user?.email}
                </span>
              </div>
            </div>

            {memberSince ? (
              <p className="home-account-since">
                <Clock size={13} aria-hidden="true" />
                Member since {memberSince}
              </p>
            ) : null}

            <div className="home-shortcuts">
              <Link className="home-shortcut" to="/profile">
                <span className="home-shortcut-icon" aria-hidden="true">
                  <User size={18} />
                </span>
                <span className="home-shortcut-copy">
                  <strong>Profile &amp; settings</strong>
                  <span>Update your name, password, or account.</span>
                </span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link className="home-shortcut" to="/history">
                <span className="home-shortcut-icon is-mint" aria-hidden="true">
                  <History size={18} />
                </span>
                <span className="home-shortcut-copy">
                  <strong>Analysis history</strong>
                  <span>Reopen Skill Maps and roadmap progress.</span>
                </span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </aside>
        </div>

        <p className="home-privacy-note">
          <ShieldCheck size={14} aria-hidden="true" />
          Your resume is processed in memory. Saved analyses store only structured results and file details,
          never your uploaded file bytes.
        </p>
      </div>
    </main>
  );
}
