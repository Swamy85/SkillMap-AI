import { useState } from "react";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Circle, FileText, Target } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import Brand from "../components/Brand";
import ProgressSteps from "../components/analysis/ProgressSteps";
import "../styles/analysis-mode.css";

const modes = [
  {
    id: "resume",
    title: "Resume Analysis",
    description: "Analyze your resume to understand your current skills, strengths, and improvement areas.",
    features: ["Upload your resume", "Get your Skill Map", "Personal learning roadmap"],
    icon: FileText,
    recommended: true,
  },
  {
    id: "job",
    title: "Job-Based Analysis",
    description: "Compare your resume with a job description to find skill gaps and get a job-specific learning plan.",
    features: ["Upload your resume", "Paste job description", "Get skill match and gap analysis"],
    icon: Target,
    recommended: false,
  },
];

export default function AnalysisMode() {
  const location = useLocation();
  const [selectedMode, setSelectedMode] = useState(() => location.state?.selectedMode === "job" ? "job" : "resume");
  const navigate = useNavigate();

  function handleKeyDown(event, currentIndex) {
    let nextIndex;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") nextIndex = (currentIndex + 1) % modes.length;
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") nextIndex = (currentIndex + modes.length - 1) % modes.length;
    if (nextIndex !== undefined) {
      event.preventDefault();
      setSelectedMode(modes[nextIndex].id);
      document.getElementById(`analysis-mode-${modes[nextIndex].id}`)?.focus();
    }
  }

  return (
    <main className="analysis-mode-page">
      <header className="analysis-topbar">
        <Link className="analysis-back" to="/home" aria-label="Back to Skill Map home"><ArrowLeft size={23} /><Brand interactive={false} /></Link>
        <ProgressSteps currentStep={1} />
      </header>

      <section className="mode-content" aria-labelledby="mode-heading">
        <div className="mode-intro">
          <p className="mode-kicker">PERSONALIZED TO YOUR GOAL</p>
          <h1 id="mode-heading">Choose Your Analysis Mode</h1>
          <p>Pick the mode that fits your goal.</p>
        </div>

        <div className="mode-cards" role="radiogroup" aria-labelledby="mode-heading">
          {modes.map((mode, index) => {
            const Icon = mode.icon;
            const isSelected = selectedMode === mode.id;
            return (
              <button
                key={mode.id}
                id={`analysis-mode-${mode.id}`}
                type="button"
                role="radio"
                aria-checked={isSelected}
                className={`mode-card${isSelected ? " selected" : ""}`}
                onClick={() => setSelectedMode(mode.id)}
                onKeyDown={(event) => handleKeyDown(event, index)}
                tabIndex={isSelected ? 0 : -1}
              >
                <span className="mode-selection" aria-hidden="true">{isSelected ? <Check size={17} strokeWidth={3} /> : <Circle size={25} strokeWidth={1.8} />}</span>
                <span className="mode-icon" aria-hidden="true"><Icon size={37} strokeWidth={1.9} /></span>
                <span className="mode-title-row">
                  <span className="mode-title">{mode.title}</span>
                  {mode.recommended && <span className="recommended-badge">Recommended</span>}
                </span>
                <span className="mode-description">{mode.description}</span>
                <span className="mode-features">
                  {mode.features.map((feature) => <span className="mode-feature" key={feature}><CheckCircle2 size={20} strokeWidth={2.5} /><span>{feature}</span></span>)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mode-actions">
          <span className="selection-hint"><CheckCircle2 size={16} />You can change this later</span>
          <button className="continue-button" type="button" onClick={() => navigate("/analyze/details", { state: { selectedMode } })}>
            Continue <ArrowRight size={20} />
          </button>
        </div>
      </section>
    </main>
  );
}
