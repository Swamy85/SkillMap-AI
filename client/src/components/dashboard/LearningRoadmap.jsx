import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  ChevronDown,
  Circle,
  CircleCheck,
  Clock,
  Lightbulb,
  ListChecks,
  LoaderCircle,
  RefreshCw
} from "lucide-react";

function normalizePriority(priority) {
  const value = String(priority ?? "medium").toLowerCase();
  return value === "high" || value === "low" ? value : "medium";
}

function getStepOrder(item, index) {
  const order = Number(item?.order);
  return Number.isInteger(order) && order > 0 ? order : index + 1;
}

function getEmptyDescription({ reason, mode }) {
  if (reason === "no_skills") {
    return "No skills were extracted from your resume, so there are no skill gaps to build a roadmap from. Try an analysis with a resume that lists your skills and experience.";
  }
  if (reason === "no_gaps") {
    return mode === "job"
      ? "Your resume already covers the job requirements that were checked, so no learning steps were needed for this analysis."
      : "Your extracted skills all have solid estimated proficiency, so no lower-proficiency gaps were found.";
  }
  return "No learning steps were needed for this analysis.";
}

export default function LearningRoadmap({
  items = [],
  mode,
  isSample = false,
  status = "ready",
  reason = null,
  error = null,
  targetRole = null,
  onRetry,
  completedSteps = [],
  canTrackProgress = false,
  onToggleStep,
  progressUpdatingOrder = null,
  progressError = null,
  canRegenerate = false,
  regenerating = false,
  regenerateError = null,
  onRegenerate
}) {
  const [expanded, setExpanded] = useState(false);
  const [confirmingRegenerate, setConfirmingRegenerate] = useState(false);

  const hasItems = status === "ready" && items.length > 0;
  const isOpen = expanded && hasItems;
  const completedStepSet = new Set(Array.isArray(completedSteps) ? completedSteps : []);
  const totalSteps = items.length;
  const completedStepCount = hasItems
    ? items.filter((item, index) => completedStepSet.has(getStepOrder(item, index))).length
    : 0;
  const progressPercent = totalSteps > 0 ? Math.round((completedStepCount / totalSteps) * 100) : 0;
  const progressBusy = progressUpdatingOrder !== null && progressUpdatingOrder !== undefined;
  const showProgress = canTrackProgress && hasItems;
  const canTrackSteps = canTrackProgress && typeof onToggleStep === "function";
  const canRunRegenerate = typeof onRegenerate === "function";

  const totalHours = items.reduce((total, item) => {
    const hours = Number(item?.estimatedHours);
    return Number.isFinite(hours) ? total + hours : total;
  }, 0);

  let eyebrow = "PERSONALIZED PLAN";
  let description = mode === "job"
    ? "A step-by-step plan to close the skill gaps found for this role."
    : "A step-by-step plan to strengthen the skills that need attention.";

  if (isSample) {
    eyebrow = "SAMPLE PLAN";
    description = mode === "job"
      ? "Example steps to build toward the sample target role."
      : "Example steps to keep building your personal skill profile.";
  } else if (status === "loading") {
    eyebrow = "GENERATING ROADMAP";
    description = "Building your learning plan from the gaps in this analysis. This can take a moment with a local model.";
  } else if (status === "error") {
    eyebrow = "ROADMAP UNAVAILABLE";
    description = "The roadmap could not be generated for this analysis.";
  } else if (!hasItems) {
    eyebrow = reason === "no_gaps" ? "NO GAPS FOUND" : "NO SKILLS TO PLAN";
    description = getEmptyDescription({ reason, mode });
  } else if (mode === "job" && targetRole) {
    description = `A step-by-step plan to close the skill gaps for ${targetRole}.`;
  }

  function handleConfirmRegenerate() {
    setConfirmingRegenerate(false);
    if (canRunRegenerate && !regenerating) onRegenerate();
  }

  function handleRetryRegenerate() {
    if (canRunRegenerate && !regenerating) onRegenerate();
  }

  return (
    <section className={`roadmap-panel${isOpen ? " is-expanded" : ""}`} id="learning-roadmap" aria-labelledby="roadmap-heading">
      <div className="roadmap-summary">
        <span className="roadmap-icon"><BookOpen size={28} strokeWidth={2.1} /></span>
        <div className="roadmap-copy">
          <span className="section-eyebrow">{eyebrow}</span>
          <h2 id="roadmap-heading">Learning Roadmap</h2>
          <p>{description}</p>
        </div>
        {hasItems && (
          <button
            className="roadmap-button"
            type="button"
            aria-expanded={expanded}
            aria-controls="roadmap-details"
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? "Hide Roadmap" : "View Roadmap"} {expanded ? <ChevronDown className="chevron-up" size={18} /> : <ArrowRight size={19} />}
          </button>
        )}
      </div>

      {status === "loading" && (
        <div className="roadmap-state roadmap-loading" role="status" aria-live="polite">
          <LoaderCircle className="roadmap-spinner" size={22} aria-hidden="true" />
          <div>
            <strong>Generating your learning roadmap…</strong>
            <p>Finding real learning steps for the gaps in this analysis. The rest of your dashboard is ready to review.</p>
          </div>
        </div>
      )}

      {status === "error" && (
        <div className="roadmap-state roadmap-error" role="alert">
          <span className="roadmap-error-icon" aria-hidden="true"><AlertTriangle size={20} /></span>
          <div className="roadmap-error-copy">
            <strong>We couldn&apos;t generate your roadmap</strong>
            <p>{error?.message || "Please try again."}</p>
            {error?.retryable && typeof onRetry === "function" ? (
              <button className="roadmap-retry-button" type="button" onClick={onRetry}>
                <RefreshCw size={15} aria-hidden="true" />
                Retry roadmap
              </button>
            ) : (
              <span className="roadmap-state-note">Retry is not available for this error.</span>
            )}
          </div>
        </div>
      )}

      {status === "ready" && !hasItems && (
        <div className="roadmap-state roadmap-empty">
          <CircleCheck size={21} aria-hidden="true" />
          <div>
            <strong>{reason === "no_gaps" ? "No learning gaps to target" : "No roadmap steps needed"}</strong>
            <p>{getEmptyDescription({ reason, mode })}</p>
          </div>
        </div>
      )}

      {showProgress && (
        <div className="roadmap-progress">
          <div className="roadmap-progress-head">
            <strong>Roadmap progress</strong>
            <span>
              {completedStepCount} of {totalSteps} step{totalSteps === 1 ? "" : "s"} completed · {progressPercent}%
            </span>
          </div>
          <div
            className="roadmap-progress-track"
            role="progressbar"
            aria-label="Roadmap progress"
            aria-valuemin={0}
            aria-valuemax={totalSteps}
            aria-valuenow={completedStepCount}
          >
            <span style={{ width: `${progressPercent}%` }} />
          </div>
          {progressError ? (
            <p className="roadmap-progress-error" role="alert">{progressError}</p>
          ) : null}
        </div>
      )}

      {canRegenerate && (
        <div className="roadmap-regenerate">
          {regenerating ? (
            <div className="roadmap-state roadmap-loading" role="status" aria-live="polite">
              <LoaderCircle className="roadmap-spinner" size={22} aria-hidden="true" />
              <div>
                <strong>Regenerating your roadmap…</strong>
                <p>A new AI-generated plan is being created. Your current progress resets when the new roadmap is saved.</p>
              </div>
            </div>
          ) : confirmingRegenerate ? (
            <div className="roadmap-confirm" role="group" aria-label="Confirm roadmap regeneration">
              <div>
                <strong>Regenerate this roadmap?</strong>
                <p>
                  This replaces the saved roadmap with a new AI-generated plan and resets your progress
                  {completedStepCount > 0 ? ` (${completedStepCount} of ${totalSteps} step${totalSteps === 1 ? "" : "s"} completed)` : ""}.
                </p>
              </div>
              <div className="roadmap-confirm-actions">
                <button className="roadmap-confirm-button" type="button" onClick={handleConfirmRegenerate}>
                  Regenerate
                </button>
                <button className="roadmap-cancel-button" type="button" onClick={() => setConfirmingRegenerate(false)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              className="roadmap-regenerate-button"
              type="button"
              onClick={() => setConfirmingRegenerate(true)}
              disabled={progressBusy || !canRunRegenerate}
            >
              <RefreshCw size={15} aria-hidden="true" />
              Regenerate roadmap
            </button>
          )}

          {regenerateError && !regenerating ? (
            <div className="roadmap-regenerate-error" role="alert">
              <span>{regenerateError.message || "Could not regenerate the roadmap. Please try again."}</span>
              {regenerateError.retryable && canRunRegenerate ? (
                <button type="button" onClick={handleRetryRegenerate}>
                  <RefreshCw size={13} aria-hidden="true" />
                  Retry
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      )}

      {isOpen && (
        <div className="roadmap-details" id="roadmap-details">
          <p className="roadmap-plan-summary">
            {items.length} step{items.length === 1 ? "" : "s"}
            {totalHours > 0 ? ` · about ${Math.round(totalHours)} estimated hours` : ""}
          </p>
          {items.map((item, index) => {
            const priority = normalizePriority(item.priority);
            const order = getStepOrder(item, index);
            const hours = Number(item.estimatedHours);
            const isCompleted = completedStepSet.has(order);
            const isUpdating = progressUpdatingOrder === order;
            return (
              <article className={`roadmap-step${isCompleted ? " is-completed" : ""}`} key={`${item.skill}-${order}-${index}`}>
                <span className="roadmap-step-number">{order}</span>
                <div className="roadmap-step-content">
                  <div className="roadmap-step-title">
                    <h3>{item.skill}</h3>
                    <span className={`priority priority-${priority}`}>{priority} priority</span>
                    {item.phase ? <span className="roadmap-phase">Phase {item.phase}</span> : null}
                    {Number.isFinite(hours) ? (
                      <span className="roadmap-hours"><Clock size={13} aria-hidden="true" />~{Math.round(hours)} hrs</span>
                    ) : null}
                    {canTrackSteps ? (
                      <button
                        className={`roadmap-step-toggle${isCompleted ? " is-completed" : ""}`}
                        type="button"
                        aria-pressed={isCompleted}
                        aria-label={isCompleted ? `Mark ${item.skill} as not completed` : `Mark ${item.skill} as completed`}
                        disabled={progressBusy || regenerating}
                        onClick={() => onToggleStep(order, !isCompleted)}
                      >
                        {isUpdating ? (
                          <LoaderCircle className="roadmap-spinner" size={14} aria-hidden="true" />
                        ) : isCompleted ? (
                          <CircleCheck size={14} aria-hidden="true" />
                        ) : (
                          <Circle size={14} aria-hidden="true" />
                        )}
                        <span>{isUpdating ? "Saving…" : isCompleted ? "Completed" : "Mark complete"}</span>
                      </button>
                    ) : null}
                  </div>
                  {item.rationale && <p><CircleCheck size={15} aria-hidden="true" />{item.rationale}</p>}
                  {Array.isArray(item.objectives) && item.objectives.length > 0 && (
                    <div className="roadmap-objectives-block">
                      <span className="roadmap-objectives-label"><ListChecks size={14} aria-hidden="true" />Objectives</span>
                      <ul className="roadmap-objectives">
                        {item.objectives.map((objective, objectiveIndex) => (
                          <li key={`${objective}-${objectiveIndex}`}>{objective}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {item.project && <p><Lightbulb size={15} aria-hidden="true" />Project: {item.project}</p>}
                </div>
              </article>
            );
          })}
          <p className="roadmap-sample-note">
            {isSample
              ? "Example recommendations for preview only; no analysis was performed."
              : "AI-generated suggestions based on this analysis. Learning estimates are approximate and not verified assessments."}
          </p>
        </div>
      )}
    </section>
  );
}
