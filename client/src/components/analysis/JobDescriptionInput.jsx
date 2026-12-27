import { useRef } from "react";
import { X } from "lucide-react";

export const JOB_DESCRIPTION_MIN_LENGTH = 30;
export const JOB_DESCRIPTION_MAX_LENGTH = 10000;

export default function JobDescriptionInput({ value, onChange, required, error }) {
  const textareaRef = useRef(null);
  const helper = required
    ? "Add the job description to get a role-specific skill match and gap analysis."
    : "Leave this empty to generate a general Skill Map from your resume.";

  return (
    <section className="details-card job-description-card" aria-labelledby="job-description-title">
      <div className="details-card-heading">
        <h2 id="job-description-title">Job Description</h2>
        <span className={required ? "field-required" : "field-optional"}>{required ? "Required" : "Optional"}</span>
      </div>
      <p className="job-description-intro">{required ? "Tailor your analysis to a specific role." : "Add a role to make your Skill Map more specific."}</p>
      <div className={`textarea-wrap${error ? " has-error" : ""}`}>
        <label className="visually-hidden" htmlFor="job-description">Paste the job description</label>
        <textarea
          ref={textareaRef}
          id="job-description"
          value={value}
          maxLength={JOB_DESCRIPTION_MAX_LENGTH}
          placeholder="Paste the job description here..."
          aria-required={required}
          aria-invalid={Boolean(error)}
          aria-describedby="job-description-help job-description-count job-description-error"
          onChange={(event) => onChange(event.target.value)}
        />
        {value && <button className="clear-description" type="button" onClick={() => { onChange(""); textareaRef.current?.focus(); }} aria-label="Clear job description"><X size={17} /></button>}
      </div>
      <div className="description-meta">
        <p className={`field-error${error ? " visible" : ""}`} id="job-description-error" role="alert">{error}</p>
        <span className="character-count" id="job-description-count">{value.length.toLocaleString()} / {JOB_DESCRIPTION_MAX_LENGTH.toLocaleString()}</span>
      </div>
      <p className={`job-description-help${required ? " is-required" : ""}`} id="job-description-help">{helper}</p>
      {value.length > 0 && value.length < JOB_DESCRIPTION_MIN_LENGTH && !error && <p className="field-hint">Enter at least {JOB_DESCRIPTION_MIN_LENGTH} characters.</p>}
    </section>
  );
}
