import { useEffect, useState } from "react";
import {
  AlertCircle,
  FileText,
  History,
  LoaderCircle,
  LogIn,
  RefreshCw,
  RotateCcw,
  Target,
  User
} from "lucide-react";
import { Link, Navigate, useLocation } from "react-router-dom";
import Brand from "../components/Brand";
import AnalysisEvidence from "../components/dashboard/AnalysisEvidence";
import LearningRoadmap from "../components/dashboard/LearningRoadmap";
import SkillCategoryList from "../components/dashboard/SkillCategoryList";
import SkillOverview from "../components/dashboard/SkillOverview";
import SkillRadarChart from "../components/dashboard/SkillRadarChart";
import SkillSummaryCards from "../components/dashboard/SkillSummaryCards";
import { developmentDashboardSamples } from "../data/developmentDashboardSample";
import { useAuth } from "../hooks/useAuth";
import { generateRoadmapRequest, getAnalysisRequest, updateRoadmapProgressRequest } from "../services/analysisApi";
import { buildDashboardData } from "../utils/buildDashboardData";
import "../styles/dashboard.css";

const EMPTY_ROADMAP = Object.freeze({
  status: "loading",
  items: [],
  reason: null,
  error: null,
  meta: null
});

const savedDateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function formatSavedDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : savedDateFormatter.format(date);
}

function DashboardHeader({ children }) {
  return (
    <header className="dashboard-header">
      <Link className="dashboard-brand-link" to="/home" aria-label="Skill Map home">
        <Brand interactive={false} />
      </Link>
      <div className="dashboard-header-actions">{children}</div>
    </header>
  );
}

function AccountLinks() {
  const { isAuthenticated } = useAuth();

  if (isAuthenticated) {
    return (
      <>
        <Link className="new-analysis-link dashboard-profile-link" to="/profile">
          <User size={15} aria-hidden="true" />
          Profile
        </Link>
        <Link className="new-analysis-link dashboard-history-link" to="/history">
          <History size={15} aria-hidden="true" />
          History
        </Link>
      </>
    );
  }

  return (
    <Link className="new-analysis-link dashboard-signin-link" to="/login" state={{ from: "/history" }}>
      <LogIn size={15} aria-hidden="true" />
      Sign in to save
    </Link>
  );
}

function buildInitialRoadmapState({ samplePreview, data, savedRecord }) {
  if (samplePreview) {
    return { status: "ready", items: data.roadmap, reason: null, error: null, meta: null };
  }

  const storedRoadmap = savedRecord?.roadmap;
  if (storedRoadmap?.generatedAt) {
    return {
      status: "ready",
      items: Array.isArray(storedRoadmap.items) ? storedRoadmap.items : [],
      reason: storedRoadmap.reason ?? null,
      error: null,
      meta: storedRoadmap.meta ?? null
    };
  }

  return EMPTY_ROADMAP;
}

function DashboardView({ mode, data, analysisResult, samplePreview, savedRecord = null }) {
  const { token, clearSession } = useAuth();
  const savedId = savedRecord?.id ?? null;

  // A saved roadmap (including an empty no-gap roadmap) is shown as-is; the AI
  // is only called when no roadmap has been stored for this analysis yet.
  const [roadmapState, setRoadmapState] = useState(() =>
    buildInitialRoadmapState({ samplePreview, data, savedRecord })
  );
  const [hasPersistedRoadmap, setHasPersistedRoadmap] = useState(() =>
    Boolean(!samplePreview && savedRecord?.roadmap?.generatedAt)
  );
  const [completedSteps, setCompletedSteps] = useState(() =>
    Array.isArray(savedRecord?.roadmap?.completedSteps) ? savedRecord.roadmap.completedSteps : []
  );
  const [progressUpdatingOrder, setProgressUpdatingOrder] = useState(null);
  const [progressError, setProgressError] = useState("");
  const [regenerating, setRegenerating] = useState(false);
  const [regenerateError, setRegenerateError] = useState(null);

  const roadmapAnalysis = !samplePreview ? analysisResult : null;
  const roadmapMode = !samplePreview ? mode : null;
  const shouldGenerateRoadmap =
    Boolean(roadmapAnalysis) && !hasPersistedRoadmap && roadmapState.status === "loading";

  useEffect(() => {
    if (!shouldGenerateRoadmap || !roadmapAnalysis) return undefined;

    const controller = new AbortController();
    let active = true;

    generateRoadmapRequest({
      mode: roadmapMode,
      analysis: roadmapAnalysis,
      analysisId: savedId,
      token,
      signal: controller.signal
    })
      .then((result) => {
        if (!active) return;
        if (savedId && result?.analysisId === savedId) setHasPersistedRoadmap(true);
        setRoadmapState({
          status: "ready",
          items: Array.isArray(result.roadmap) ? result.roadmap : [],
          reason: result.reason ?? null,
          error: null,
          meta: result.meta ?? null
        });
      })
      .catch((error) => {
        if (!active || error?.name === "AbortError") return;
        if (error?.status === 401) {
          clearSession();
          if (savedId) return;
        }
        setRoadmapState({
          status: "error",
          items: [],
          reason: null,
          error: {
            message: error?.message || "Could not generate a learning roadmap. Please try again.",
            code: error?.code || "ROADMAP_FAILED",
            retryable: Boolean(error?.retryable)
          },
          meta: null
        });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [clearSession, hasPersistedRoadmap, roadmapAnalysis, roadmapMode, savedId, shouldGenerateRoadmap, token]);

  const handleRetryRoadmap = () => {
    setRoadmapState(EMPTY_ROADMAP);
  };

  async function handleToggleStep(order, completed) {
    if (!savedId || !token || progressUpdatingOrder !== null || regenerating) return;

    setProgressUpdatingOrder(order);
    setProgressError("");

    try {
      const data = await updateRoadmapProgressRequest({ analysisId: savedId, order, completed, token });
      setCompletedSteps(Array.isArray(data.roadmap?.completedSteps) ? data.roadmap.completedSteps : []);
    } catch (error) {
      if (error?.status === 401) {
        clearSession();
        return;
      }
      setProgressError(error?.message || "Could not update roadmap progress. Please try again.");
    } finally {
      setProgressUpdatingOrder(null);
    }
  }

  async function handleRegenerateRoadmap() {
    if (!savedId || !token || !roadmapAnalysis || !roadmapMode || regenerating) return;

    setRegenerating(true);
    setRegenerateError(null);
    setProgressError("");

    try {
      const result = await generateRoadmapRequest({
        mode: roadmapMode,
        analysis: roadmapAnalysis,
        analysisId: savedId,
        token
      });

      // Only replace local state once the new roadmap is persisted for this
      // saved analysis; otherwise steps and progress would drift from the server.
      if (result?.analysisId !== savedId) {
        setRegenerateError({
          message: "Your new roadmap could not be saved. Please try again.",
          retryable: true
        });
        return;
      }

      setHasPersistedRoadmap(true);
      setCompletedSteps([]);
      setRoadmapState({
        status: "ready",
        items: Array.isArray(result.roadmap) ? result.roadmap : [],
        reason: result.reason ?? null,
        error: null,
        meta: result.meta ?? null
      });
    } catch (error) {
      if (error?.name === "AbortError") return;
      if (error?.status === 401) {
        clearSession();
        return;
      }
      setRegenerateError({
        message: error?.message || "Could not regenerate the roadmap. Please try again.",
        retryable: Boolean(error?.retryable)
      });
    } finally {
      setRegenerating(false);
    }
  }

  const ModeIcon = mode === "job" ? Target : FileText;
  const extractedCount = analysisResult?.resume?.extractedSkills?.length ?? 0;
  const subtitle = samplePreview
    ? mode === "job"
      ? `Analysis for ${data.targetRole || "your target role"}`
      : "Your personal skill assessment"
    : mode === "job"
      ? `Analysis for ${data.targetRole || "your target role"}`
      : "Your personal skill profile";
  const sourceFile = !samplePreview && analysisResult?.resume?.fileName ? ` · ${analysisResult.resume.fileName}` : "";
  const savedNote = savedRecord?.createdAt ? ` · Saved ${formatSavedDate(savedRecord.createdAt)}` : "";
  const noticeText = samplePreview
    ? "This is illustrative development data. No resume or job description was analyzed."
    : mode === "job"
      ? "Generated from your resume and job description. Proficiency levels are AI inferences, not verified assessments."
      : "Generated from your resume. Proficiency levels are AI inferences, not verified assessments.";

  return (
    <main className="dashboard-page" id="home">
      <DashboardHeader>
        <span className={`dashboard-mode-badge${mode === "job" ? " mode-job" : " mode-resume"}`}>
          <ModeIcon size={17} />
          {mode === "job" ? "Job-Based Analysis" : "Resume Analysis"}
        </span>
        <AccountLinks />
        <Link className="new-analysis-link" to="/analyze">
          <RotateCcw size={16} />
          Start New Analysis
        </Link>
      </DashboardHeader>

      <div className="dashboard-content">
        <section className="dashboard-intro" aria-labelledby="dashboard-title">
          <div>
            <div className="dashboard-title-line">
              <h1 id="dashboard-title">Your Skill Map</h1>
              {samplePreview ? (
                <span className="sample-preview-badge"><span />Sample Preview</span>
              ) : (
                <span className="analysis-complete-badge"><span />{savedRecord ? "Saved analysis" : "Analysis complete"}</span>
              )}
            </div>
            <p>{subtitle}{sourceFile}{savedNote}</p>
          </div>
          <div className="dashboard-notice"><span>i</span>{noticeText}</div>
        </section>

        <SkillSummaryCards data={data} mode={mode} isSample={samplePreview} />

        <div className="dashboard-main-grid">
          <SkillRadarChart candidateSeries={data.candidateSeries} requirementSeries={data.requirementSeries} mode={mode} isSample={samplePreview} />
          <SkillOverview skills={data.skillOverview} isSample={samplePreview} />
        </div>

        <SkillCategoryList categories={data.categories} mode={mode} isSample={samplePreview} />

        {!samplePreview && <AnalysisEvidence analysis={analysisResult} />}

        <LearningRoadmap
          items={samplePreview ? data.roadmap : roadmapState.items}
          mode={mode}
          isSample={samplePreview}
          status={samplePreview ? "ready" : roadmapState.status}
          reason={roadmapState.reason}
          error={roadmapState.error}
          targetRole={data.targetRole}
          onRetry={handleRetryRoadmap}
          completedSteps={samplePreview ? [] : completedSteps}
          canTrackProgress={Boolean(savedId && !samplePreview && hasPersistedRoadmap)}
          onToggleStep={handleToggleStep}
          progressUpdatingOrder={progressUpdatingOrder}
          progressError={progressError}
          canRegenerate={Boolean(savedId && !samplePreview && hasPersistedRoadmap)}
          regenerating={regenerating}
          regenerateError={regenerateError}
          onRegenerate={handleRegenerateRoadmap}
        />

        <footer className="dashboard-footer">
          <span>Skill Map <span aria-hidden="true">·</span> {samplePreview ? "sample dashboard" : "AI-assisted resume analysis"}</span>
          <span>
            {samplePreview
              ? "Illustrative sample data for preview only."
              : `Extracted from ${extractedCount} skill${extractedCount === 1 ? "" : "s"} · Proficiency estimates are inferences based on resume evidence.`}
          </span>
        </footer>
      </div>
    </main>
  );
}

function SavedAnalysisPage({ analysisId }) {
  const { token, clearSession } = useAuth();
  const [savedState, setSavedState] = useState({ status: "loading", record: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!token) return undefined;

    const controller = new AbortController();
    let active = true;

    getAnalysisRequest({ analysisId, token, signal: controller.signal })
      .then((record) => {
        if (active) setSavedState({ status: "ready", record, error: null });
      })
      .catch((error) => {
        if (!active || error?.name === "AbortError") return;
        if (error?.status === 401) {
          clearSession();
          return;
        }
        setSavedState({
          status: "error",
          record: null,
          error: {
            message: error?.message || "Could not load this saved analysis. Please try again.",
            code: error?.code || "ANALYSIS_LOAD_FAILED",
            status: error?.status ?? 0,
            retryable: Boolean(error?.retryable)
          }
        });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [analysisId, clearSession, reloadKey, token]);

  function retryLoad() {
    setSavedState({ status: "loading", record: null, error: null });
    setReloadKey((key) => key + 1);
  }

  if (savedState.status === "ready" && savedState.record) {
    const record = savedState.record;
    const mode = record.mode === "job" ? "job" : "resume";
    return (
      <DashboardView
        key={record.id}
        mode={mode}
        data={buildDashboardData(record.analysis)}
        analysisResult={record.analysis}
        samplePreview={false}
        savedRecord={record}
      />
    );
  }

  if (savedState.status === "error") {
    const error = savedState.error;
    const isForbidden = error?.status === 403;
    const isNotFound = error?.status === 404 || error?.code === "INVALID_ANALYSIS_ID";

    let title = "We couldn't load this saved analysis";
    let description = error?.message || "Please try again.";

    if (isForbidden) {
      title = "You don't have access to this analysis";
      description = "This saved analysis belongs to a different account. Open your own history to see the analyses saved for this account.";
    } else if (isNotFound) {
      title = "Saved analysis not found";
      description =
        error?.code === "INVALID_ANALYSIS_ID"
          ? "This analysis link isn't valid. Open your history to choose a saved analysis."
          : "This analysis may have been deleted, or the link is no longer valid. Open your history to see your saved analyses.";
    }

    return (
      <main className="dashboard-page" id="home">
        <DashboardHeader>
          <AccountLinks />
          <Link className="new-analysis-link" to="/analyze">
            <RotateCcw size={16} aria-hidden="true" />
            Start New Analysis
          </Link>
        </DashboardHeader>
        <div className="dashboard-content">
          <section className="dashboard-state-card" role="alert">
            <span className="dashboard-state-icon is-error" aria-hidden="true">
              <AlertCircle size={27} />
            </span>
            <h1>{title}</h1>
            <p>{description}</p>
            <div className="dashboard-state-actions">
              {error?.retryable ? (
                <button className="dashboard-retry-button" type="button" onClick={retryLoad}>
                  <RefreshCw size={16} aria-hidden="true" />
                  Try again
                </button>
              ) : null}
              <Link className="dashboard-state-link" to="/history">
                <History size={16} aria-hidden="true" />
                Back to history
              </Link>
              <Link className="dashboard-state-link is-secondary" to="/analyze">
                Start new analysis
              </Link>
            </div>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="dashboard-page" id="home">
      <DashboardHeader>
        <AccountLinks />
        <Link className="new-analysis-link" to="/analyze">
          <RotateCcw size={16} aria-hidden="true" />
          Start New Analysis
        </Link>
      </DashboardHeader>
      <div className="dashboard-content">
        <section className="dashboard-state-card" role="status" aria-live="polite">
          <span className="dashboard-state-icon" aria-hidden="true">
            <LoaderCircle className="dashboard-spinner" size={27} />
          </span>
          <h1>Loading your saved analysis…</h1>
          <p>Fetching the Skill Map and any saved learning roadmap from your history.</p>
        </section>
      </div>
    </main>
  );
}

export default function SkillMapDashboard() {
  const location = useLocation();

  // Development-only sample preview for UI testing:
  // /analyze/results?sample=resume or /analyze/results?sample=job
  // Real analysis results never fall back to sample data.
  const sampleParam = new URLSearchParams(location.search).get("sample");
  const isDevSample = Boolean(import.meta.env.DEV) && (sampleParam === "resume" || sampleParam === "job");

  const savedMatch = /^\/analyze\/results\/([^/]+)\/?$/.exec(location.pathname);
  const savedId = !isDevSample && savedMatch ? savedMatch[1] : null;
  if (savedId) return <SavedAnalysisPage analysisId={savedId} />;

  const { selectedMode, analysis } = location.state ?? {};

  let mode;
  let data;
  let samplePreview = false;
  let analysisResult = null;
  let redirectToAnalyze = false;

  if (isDevSample) {
    mode = sampleParam;
    data = developmentDashboardSamples[mode];
    samplePreview = true;
  } else {
    const validAnalysis =
      analysis &&
      (analysis.mode === "resume" || analysis.mode === "job") &&
      analysis.analysisStatus === "completed" &&
      analysis.resume;
    if (!validAnalysis || (selectedMode && selectedMode !== analysis.mode)) {
      redirectToAnalyze = true;
    } else {
      mode = analysis.mode;
      analysisResult = analysis;
      data = buildDashboardData(analysis);
    }
  }

  if (redirectToAnalyze) return <Navigate to="/analyze" replace />;

  return (
    <DashboardView
      mode={mode}
      data={data}
      analysisResult={analysisResult}
      samplePreview={samplePreview}
    />
  );
}
