import { useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import Brand from "../components/Brand";
import JobDescriptionInput, { JOB_DESCRIPTION_MIN_LENGTH, JOB_DESCRIPTION_MAX_LENGTH } from "../components/analysis/JobDescriptionInput";
import ProgressSteps from "../components/analysis/ProgressSteps";
import ResumeUpload from "../components/analysis/ResumeUpload";
import "../styles/analysis-details.css";

const MAX_RESUME_SIZE = 5 * 1024 * 1024;
const ALLOWED_RESUME_EXTENSIONS = ["pdf", "doc", "docx"];

export default function AnalysisDetails() {
  const location = useLocation();
  const navigate = useNavigate();
  const selectedMode = location.state?.selectedMode;
  const [resumeFile, setResumeFile] = useState(null);
  const [jobDescription, setJobDescription] = useState("");
  const [resumeError, setResumeError] = useState("");
  const [jobDescriptionError, setJobDescriptionError] = useState("");
  const [submitAttempted, setSubmitAttempted] = useState(false);

  if (selectedMode !== "resume" && selectedMode !== "job") {
    return <Navigate to="/analyze" replace />;
  }

  const jobDescriptionRequired = selectedMode === "job";
  const descriptionValid = jobDescription.length <= JOB_DESCRIPTION_MAX_LENGTH
    && (!jobDescriptionRequired || jobDescription.trim().length >= JOB_DESCRIPTION_MIN_LENGTH)
    && (jobDescription.length === 0 || jobDescription.trim().length >= JOB_DESCRIPTION_MIN_LENGTH);
  const formValid = Boolean(resumeFile) && descriptionValid;

  function handleJobDescriptionChange(value) {
    setJobDescription(value);
    if (!submitAttempted) return;
    if (jobDescriptionRequired && value.trim().length === 0) setJobDescriptionError("Add a job description to continue in Job-Based Analysis.");
    else if (value.trim().length > 0 && value.trim().length < JOB_DESCRIPTION_MIN_LENGTH) setJobDescriptionError(`Enter at least ${JOB_DESCRIPTION_MIN_LENGTH} characters.`);
    else setJobDescriptionError("");
  }

  function handleAnalyze(event) {
    event.preventDefault();
    setSubmitAttempted(true);

    let nextResumeError = "";
    if (!resumeFile) nextResumeError = "Select a resume file before continuing.";
    else {
      const extension = resumeFile.name.split(".").pop()?.toLowerCase();
      if (!ALLOWED_RESUME_EXTENSIONS.includes(extension)) nextResumeError = "Choose a PDF, DOC, or DOCX file.";
      else if (resumeFile.size > MAX_RESUME_SIZE) nextResumeError = "This file is larger than 5 MB. Choose a smaller file.";
    }

    let nextDescriptionError = "";
    if (jobDescriptionRequired && jobDescription.trim().length === 0) nextDescriptionError = "Add a job description to continue in Job-Based Analysis.";
    else if (jobDescription.trim().length > 0 && jobDescription.trim().length < JOB_DESCRIPTION_MIN_LENGTH) nextDescriptionError = `Enter at least ${JOB_DESCRIPTION_MIN_LENGTH} characters.`;
    else if (jobDescription.length > JOB_DESCRIPTION_MAX_LENGTH) nextDescriptionError = `Keep the job description under ${JOB_DESCRIPTION_MAX_LENGTH.toLocaleString()} characters.`;

    setResumeError(nextResumeError);
    setJobDescriptionError(nextDescriptionError);
    if (nextResumeError || nextDescriptionError) return;

    navigate("/analyze/processing", {
      state: { selectedMode, resumeFile, jobDescription },
    });
  }

  return (
    <main className="analysis-details-page">
      <header className="details-topbar">
        <Link className="analysis-back" to="/analyze" state={{ selectedMode }} aria-label="Back to choose analysis mode">
          <ArrowLeft size={23} /><Brand interactive={false} />
        </Link>
        <ProgressSteps currentStep={2} />
      </header>

      <section className="details-content" aria-labelledby="details-heading">
        <div className="details-intro">
          <h1 id="details-heading">Provide Your Details</h1>
          <p>{jobDescriptionRequired ? "Upload your resume and add the job description you want to match." : "Upload your resume and optionally add a job description."}</p>
        </div>

        <form className="details-form" onSubmit={handleAnalyze} noValidate>
          <div className="details-grid">
            <ResumeUpload file={resumeFile} onFileChange={setResumeFile} error={resumeError} onErrorChange={setResumeError} />
            <JobDescriptionInput value={jobDescription} onChange={handleJobDescriptionChange} required={jobDescriptionRequired} error={jobDescriptionError} />
          </div>
          <div className="details-submit-area">
            <p className="submit-hint">{jobDescriptionRequired ? "Your resume and job description are both needed to continue." : "A job description is optional. Leave it empty for a general Skill Map."}</p>
            <button className={`analyze-submit${formValid ? "" : " is-disabled"}`} type="submit" aria-disabled={!formValid}>
              Analyze &amp; Generate Skill Map <ArrowRight size={20} />
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
