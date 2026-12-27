import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  History,
  LoaderCircle,
  LogOut,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Target,
  Trash2,
  User
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import Brand from "../components/Brand";
import { useAuth } from "../hooks/useAuth";
import { deleteAnalysisRequest, listAnalysesRequest } from "../services/analysisApi";
import "../styles/history.css";

const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function formatDate(value) {
  if (!value) return "Unknown date";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown date" : dateFormatter.format(date);
}

function modeLabel(mode) {
  return mode === "job" ? "Job-based" : "Resume";
}

function roadmapSummary(item) {
  if (!item.hasRoadmap) return "Roadmap not generated yet";
  if (item.roadmapStepCount === 0) {
    return item.roadmapReason === "no_gaps" ? "Roadmap: no gaps found" : "Roadmap: no steps needed";
  }
  const completed = Number.isInteger(item.roadmapCompletedCount) ? item.roadmapCompletedCount : 0;
  const percent = Number.isInteger(item.roadmapProgressPercent) ? item.roadmapProgressPercent : 0;
  return `Roadmap: ${completed}/${item.roadmapStepCount} step${item.roadmapStepCount === 1 ? "" : "s"} completed · ${percent}%`;
}

export default function HistoryPage() {
  const navigate = useNavigate();
  const { user, token, logout, clearSession } = useAuth();

  const [state, setState] = useState({ status: "loading", items: [], error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [confirmingId, setConfirmingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [deleteError, setDeleteError] = useState(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (!token) return undefined;

    const controller = new AbortController();
    let active = true;

    listAnalysesRequest({ token, signal: controller.signal })
      .then((data) => {
        if (!active) return;
        setState({ status: "ready", items: data.items, error: null });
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
            message: error?.message || "Could not load your analysis history. Please try again.",
            code: error?.code || "HISTORY_LOAD_FAILED",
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
    setDeleteError(null);
    setReloadKey((key) => key + 1);
  }

  function cancelDelete() {
    setConfirmingId(null);
    setDeleteError(null);
  }

  async function handleDelete(analysisId) {
    if (deletingId) return;

    setDeletingId(analysisId);
    setDeleteError(null);

    try {
      await deleteAnalysisRequest({ analysisId, token });
      setState((current) =>
        current.status === "ready"
          ? { ...current, items: current.items.filter((item) => item.id !== analysisId) }
          : current
      );
      setConfirmingId(null);
    } catch (error) {
      if (error?.status === 401) {
        clearSession();
        return;
      }
      if (error?.status === 404) {
        // Already removed elsewhere; treat it as deleted so the list stays accurate.
        setState((current) =>
          current.status === "ready"
            ? { ...current, items: current.items.filter((item) => item.id !== analysisId) }
            : current
        );
        setConfirmingId(null);
        return;
      }
      setDeleteError({
        id: analysisId,
        message: error?.message || "Could not delete this analysis. Please try again."
      });
    } finally {
      setDeletingId(null);
    }
  }

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    await logout();
    navigate("/", { replace: true });
  }

  const itemsCount = state.status === "ready" ? state.items.length : 0;

  return (
    <main className="history-page">
      <header className="history-header">
        <Link className="history-brand" to="/home" aria-label="Skill Map home">
          <Brand interactive={false} />
        </Link>
        <div className="history-header-actions">
          <Link
            className="history-user-chip"
            to="/profile"
            title="Open profile"
            aria-label={`Open profile for ${user?.name || user?.email}`}
          >
            <User size={15} aria-hidden="true" />
            <span>{user?.name || user?.email}</span>
          </Link>
          <Link className="history-new-link" to="/analyze">
            <RotateCcw size={15} aria-hidden="true" />
            New analysis
          </Link>
          <button className="history-signout-button" type="button" onClick={handleSignOut} disabled={signingOut}>
            {signingOut ? (
              <LoaderCircle className="history-spinner" size={15} aria-hidden="true" />
            ) : (
              <LogOut size={15} aria-hidden="true" />
            )}
            Sign out
          </button>
        </div>
      </header>

      <div className="history-content">
        <section className="history-intro" aria-labelledby="history-heading">
          <div>
            <p className="history-kicker">YOUR SAVED ANALYSES</p>
            <h1 id="history-heading">Analysis History</h1>
            <p>Reopen any saved Skill Map and its learning roadmap, or remove analyses you no longer need.</p>
          </div>
          {itemsCount > 0 ? (
            <span className="history-count">
              {itemsCount} saved {itemsCount === 1 ? "analysis" : "analyses"}
            </span>
          ) : null}
        </section>

        {state.status === "loading" ? (
          <section className="history-state" role="status" aria-live="polite">
            <span className="history-state-icon">
              <LoaderCircle className="history-spinner" size={26} aria-hidden="true" />
            </span>
            <strong>Loading your saved analyses…</strong>
            <p>Fetching your analysis history from the server.</p>
          </section>
        ) : null}

        {state.status === "error" ? (
          <section className="history-state history-state-error" role="alert">
            <span className="history-state-icon is-error">
              <AlertCircle size={26} aria-hidden="true" />
            </span>
            <strong>We couldn&apos;t load your analysis history</strong>
            <p>{state.error?.message || "Please try again."}</p>
            <div className="history-state-actions">
              {state.error?.retryable ? (
                <button className="history-retry-button" type="button" onClick={retryLoad}>
                  <RefreshCw size={15} aria-hidden="true" />
                  Try again
                </button>
              ) : null}
              <Link className="history-secondary-link" to="/analyze">
                Start new analysis
              </Link>
            </div>
          </section>
        ) : null}

        {state.status === "ready" && state.items.length === 0 ? (
          <section className="history-state history-state-empty">
            <span className="history-state-icon">
              <History size={27} aria-hidden="true" />
            </span>
            <strong>No saved analyses yet</strong>
            <p>
              Run a resume or job-based analysis while signed in and it will appear here automatically, along with
              its learning roadmap.
            </p>
            <Link className="history-primary-link" to="/analyze">
              Start an analysis <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </section>
        ) : null}

        {state.status === "ready" && state.items.length > 0 ? (
          <ul className="history-list" aria-label="Saved analyses">
            {state.items.map((item) => {
              const ModeIcon = item.mode === "job" ? Target : FileText;
              const isConfirming = confirmingId === item.id;
              const isDeleting = deletingId === item.id;
              const itemError = deleteError?.id === item.id ? deleteError.message : null;

              return (
                <li key={item.id} className="history-card">
                  <span
                    className={`history-mode-icon ${item.mode === "job" ? "is-job" : "is-resume"}`}
                    aria-hidden="true"
                  >
                    <ModeIcon size={21} />
                  </span>

                  <div className="history-card-main">
                    <div className="history-card-title-row">
                      <h2>{item.fileName || "Resume analysis"}</h2>
                      <span className={`history-mode-badge ${item.mode === "job" ? "is-job" : "is-resume"}`}>
                        {modeLabel(item.mode)}
                      </span>
                    </div>
                    <p className="history-card-meta">
                      {item.targetRole ? (
                        <span>
                          <Target size={13} aria-hidden="true" />
                          {item.targetRole}
                        </span>
                      ) : null}
                      <span>
                        <BookOpen size={13} aria-hidden="true" />
                        {item.skillCount} skill{item.skillCount === 1 ? "" : "s"}
                      </span>
                      <span>
                        <Clock size={13} aria-hidden="true" />
                        <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
                      </span>
                    </p>
                    <p className={`history-roadmap-status${item.hasRoadmap ? " has-roadmap" : ""}`}>
                      {item.hasRoadmap ? (
                        <CheckCircle2 size={14} aria-hidden="true" />
                      ) : (
                        <BookOpen size={14} aria-hidden="true" />
                      )}
                      {roadmapSummary(item)}
                    </p>
                    {item.hasRoadmap && item.roadmapStepCount > 0 ? (
                      <div
                        className="history-progress"
                        role="progressbar"
                        aria-label={`Roadmap progress for ${item.fileName || "analysis"}`}
                        aria-valuemin={0}
                        aria-valuemax={item.roadmapStepCount}
                        aria-valuenow={Number.isInteger(item.roadmapCompletedCount) ? item.roadmapCompletedCount : 0}
                      >
                        <span className="history-progress-track">
                          <span
                            style={{
                              width: `${Number.isInteger(item.roadmapProgressPercent) ? item.roadmapProgressPercent : 0}%`
                            }}
                          />
                        </span>
                        <span className="history-progress-label">
                          {Number.isInteger(item.roadmapProgressPercent) ? item.roadmapProgressPercent : 0}%
                        </span>
                      </div>
                    ) : null}
                    {itemError ? (
                      <p className="history-delete-error" role="alert">
                        {itemError}
                      </p>
                    ) : null}
                  </div>

                  <div className="history-card-actions">
                    {isConfirming ? (
                      <div
                        className="history-confirm"
                        role="group"
                        aria-label={`Confirm deleting ${item.fileName || "analysis"}`}
                      >
                        <span>Delete this analysis?</span>
                        <button
                          className="history-danger-button"
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          disabled={isDeleting}
                        >
                          {isDeleting ? (
                            <LoaderCircle className="history-spinner" size={15} aria-hidden="true" />
                          ) : (
                            <Trash2 size={15} aria-hidden="true" />
                          )}
                          {isDeleting ? "Deleting…" : "Delete"}
                        </button>
                        <button
                          className="history-cancel-button"
                          type="button"
                          onClick={cancelDelete}
                          disabled={isDeleting}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <>
                        <Link className="history-open-link" to={`/analyze/results/${item.id}`}>
                          Open analysis <ArrowRight size={15} aria-hidden="true" />
                        </Link>
                        <button
                          className="history-delete-button"
                          type="button"
                          onClick={() => {
                            setConfirmingId(item.id);
                            setDeleteError(null);
                          }}
                          aria-label={`Delete analysis for ${item.fileName || "resume"}`}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}

        <p className="history-privacy-note">
          <ShieldCheck size={15} aria-hidden="true" />
          Saved analyses store the analysis result, your generated roadmap, and file details such as name and size —
          never the uploaded resume file itself.
        </p>
      </div>
    </main>
  );
}
