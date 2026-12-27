import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Check, Circle, FileText, LoaderCircle, RefreshCw, ShieldCheck } from "lucide-react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import Brand from "../components/Brand";
import ProgressSteps from "../components/analysis/ProgressSteps";
import { useAuth } from "../hooks/useAuth";
import { AnalysisRequestError, processAnalysisRequest } from "../services/analysisApi";
import "../styles/analysis-mode.css";
import "../styles/processing.css";

// These stages map 1:1 to real client/server milestones. A stage is marked done
// only after the backend emits the next real stage (or the final result).
const STAGES = [
  {
    id: "uploading",
    label: "Uploading resume",
    description: "Sending your document securely to the analysis service."
  },
  {
    id: "extracting_text",
    label: "Extracting document text",
    description: "Reading the readable text from your resume file."
  },
  {
    id: "identifying_skills",
    label: "Identifying skills",
    description: "Extracting evidence-backed skills, experience, and requirements."
  },
  {
    id: "preparing_analysis",
    label: "Preparing analysis",
    description: "Validating the structured result and preparing your Skill Map."
  }
];

export default function Processing() {
  const location = useLocation();
  const navigate = useNavigate();
  const { token, isAuthenticated, clearSession } = useAuth();
  const { selectedMode, resumeFile, jobDescription = "" } = location.state ?? {};
  const validSetup =
    (selectedMode === "resume" || selectedMode === "job") &&
    Boolean(resumeFile) &&
    typeof resumeFile.name === "string";

  const [activeStage, setActiveStage] = useState("uploading");
  const [completedStages, setCompletedStages] = useState([]);
  const [status, setStatus] = useState("processing");
  const [error, setError] = useState(null);

  const aliveRef = useRef(true);
  const startedRef = useRef(false);
  const abortRef = useRef(null);

  const runAnalysis = useCallback(async () => {
    if (!validSetup) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStatus("processing");
    setError(null);
    setActiveStage("uploading");
    setCompletedStages([]);

    const handleProgress = (stage) => {
      if (!aliveRef.current) return;

      if (stage === "uploading") {
        setActiveStage("uploading");
        return;
      }

      const stageIndex = STAGES.findIndex((item) => item.id === stage);
      if (stageIndex === -1) return;

      // The backend only emits a stage once previous stages have succeeded.
      setCompletedStages(STAGES.slice(0, stageIndex).map((item) => item.id));
      setActiveStage(stage);
    };

    try {
      const analysis = await processAnalysisRequest({
        resumeFile,
        mode: selectedMode,
        jobDescription,
        token,
        onProgress: handleProgress,
        signal: controller.signal
      });

      if (!aliveRef.current) return;

      setCompletedStages(STAGES.map((item) => item.id));
      setActiveStage(null);

      // Saved analyses live at their own URL so reloads and history links work.
      // Guest (and unsaved) results stay in navigation state only.
      if (analysis.savedAnalysisId) {
        navigate(`/analyze/results/${encodeURIComponent(analysis.savedAnalysisId)}`, { replace: true });
      } else {
        navigate("/analyze/results", {
          replace: true,
          state: { selectedMode, analysis }
        });
      }
    } catch (requestError) {
      if (requestError?.name === "AbortError" || !aliveRef.current) return;

      const normalized =
        requestError instanceof AnalysisRequestError
          ? requestError
          : new AnalysisRequestError("Something went wrong while analyzing your resume. Please try again.", {
              code: "UNKNOWN_ERROR",
              retryable: true
            });

      const authExpired = normalized.status === 401;
      if (authExpired) await clearSession();
      if (!aliveRef.current) return;

      setError({
        message: normalized.message,
        code: normalized.code,
        retryable: authExpired ? false : normalized.retryable,
        authExpired
      });
      setStatus("error");
    }
  }, [clearSession, jobDescription, navigate, resumeFile, selectedMode, token, validSetup]);

  useEffect(() => {
    aliveRef.current = true;

    if (validSetup && !startedRef.current) {
      startedRef.current = true;
      runAnalysis();
    }

    return () => {
      aliveRef.current = false;
    };
  }, [runAnalysis, validSetup]);

  if (!validSetup) {
    return <Navigate to="/analyze" replace />;
  }

  const modeLabel = selectedMode === "job" ? "Job-based analysis" : "Resume analysis";

  return (
    <main className="processing-page">
      <header className="analysis-topbar processing-topbar">
        <Link
          className="analysis-back"
          to="/analyze/details"
          state={{ selectedMode, resumeFile, jobDescription }}
          aria-label="Back to provided details"
        >
          <ArrowLeft size={23} />
          <Brand interactive={false} />
        </Link>
        <ProgressSteps currentStep={3} />
      </header>

      <section className="processing-content" aria-labelledby="processing-heading">
        <div className="processing-card">
          {status === "error" ? (
            <div className="processing-error" role="alert">
              <span className="processing-error-icon" aria-hidden="true">
                <AlertTriangle size={28} />
              </span>
              <p className="processing-kicker">ANALYSIS INTERRUPTED</p>
              <h1 id="processing-heading">We couldn&apos;t finish your analysis</h1>
              <p className="processing-error-message">{error?.message}</p>
              {error?.retryable && (
                <p className="processing-retry-note">This looks temporary. You can retry without re-entering your details.</p>
              )}
              {error?.authExpired && (
                <p className="processing-retry-note">
                  Your session ended before this analysis started, so it wasn&apos;t processed. Sign in again, or go back
                  to your details and re-submit.
                </p>
              )}
              <div className="processing-actions">
                {error?.retryable && (
                  <button className="processing-retry-button" type="button" onClick={runAnalysis}>
                    <RefreshCw size={17} />
                    Retry analysis
                  </button>
                )}
                {error?.authExpired && (
                  <Link className="processing-retry-button" to="/login" state={{ from: "/analyze" }}>
                    Sign in again
                  </Link>
                )}
                <Link
                  className="processing-back-button"
                  to="/analyze/details"
                  state={{ selectedMode, resumeFile, jobDescription }}
                >
                  <ArrowLeft size={17} />
                  Back to details
                </Link>
              </div>
            </div>
          ) : (
            <>
              <p className="processing-kicker">ANALYZING YOUR RESUME</p>
              <h1 id="processing-heading">
                {selectedMode === "job" ? "Matching your resume to the role" : "Building your Skill Map"}
              </h1>
              <p className="processing-subtitle">
                <FileText size={16} aria-hidden="true" />
                {resumeFile.name}
                <span aria-hidden="true">·</span>
                {modeLabel}
              </p>

              <ol className="processing-stages" aria-label="Analysis progress">
                {STAGES.map((stage) => {
                  const isCompleted = completedStages.includes(stage.id);
                  const isActive = activeStage === stage.id && !isCompleted;
                  const stageState = isCompleted ? "done" : isActive ? "active" : "pending";

                  return (
                    <li
                      key={stage.id}
                      className={`processing-stage is-${stageState}`}
                      aria-current={isActive ? "step" : undefined}
                    >
                      <span className="processing-stage-marker" aria-hidden="true">
                        {isCompleted ? (
                          <Check size={18} strokeWidth={3} />
                        ) : isActive ? (
                          <LoaderCircle className="processing-spinner" size={20} />
                        ) : (
                          <Circle size={18} />
                        )}
                      </span>
                      <span className="processing-stage-copy">
                        <strong>{stage.label}</strong>
                        <span>{stage.description}</span>
                      </span>
                      <span className="processing-stage-state">
                        {isCompleted ? "Done" : isActive ? "In progress" : "Waiting"}
                      </span>
                    </li>
                  );
                })}
              </ol>

              <p className="processing-privacy">
                <ShieldCheck size={16} aria-hidden="true" />
                {isAuthenticated
                  ? "Your analysis result and file details will be saved to your history. Your resume file itself is not permanently stored."
                  : "Your resume is processed temporarily for this analysis and is not permanently stored. Sign in before analyzing to save your results."}
              </p>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
