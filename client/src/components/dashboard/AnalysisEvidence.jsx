import { Award, BriefcaseBusiness, FolderKanban, GraduationCap, Target } from "lucide-react";

const CATEGORY_LABELS = {
  technical: "Technical",
  "programming-language": "Programming language",
  framework: "Framework",
  database: "Database",
  cloud: "Cloud",
  tool: "Development tool",
  "soft-skill": "Soft skill"
};

function joinMeta(parts, separator = " · ") {
  return parts.filter((part) => part && String(part).trim().length > 0).join(separator);
}

function formatLevel(level) {
  if (!level) return "Unknown";
  return level.charAt(0).toUpperCase() + level.slice(1);
}

function formatConfidence(confidence) {
  const value = Number(confidence);
  return `${Math.round((Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0) * 100)}%`;
}

function formatDates(startDate, endDate) {
  return [startDate, endDate].filter(Boolean).join(" – ");
}

function TextList({ items, emptyMessage }) {
  if (!items?.length) return <p className="evidence-empty">{emptyMessage}</p>;
  return (
    <ul className="evidence-list">
      {items.map((item, index) => (
        <li key={`${item}-${index}`}>{item}</li>
      ))}
    </ul>
  );
}

function ResumeProfileDetails({ resume }) {
  const education = resume.education ?? [];
  const experience = resume.experience ?? [];
  const projects = resume.projects ?? [];
  const certifications = resume.certifications ?? [];

  return (
    <section className="evidence-section" aria-labelledby="profile-details-heading">
      <div className="section-title-row">
        <div>
          <p className="section-eyebrow">FROM YOUR RESUME</p>
          <h2 id="profile-details-heading">Profile Details</h2>
        </div>
      </div>

      <div className="evidence-profile-grid">
        <article className="evidence-profile-card">
          <div className="evidence-card-heading">
            <span className="evidence-card-icon"><GraduationCap size={17} /></span>
            <h3>Education</h3>
          </div>
          {education.length === 0 ? (
            <p className="evidence-empty">No education entries were extracted.</p>
          ) : (
            <ul className="evidence-entry-list">
              {education.map((item, index) => {
                const qualification = joinMeta([item.degree, item.fieldOfStudy], ", ");
                const title = qualification || item.institution || "Education entry";
                const subtitle = joinMeta([
                  qualification && item.institution ? item.institution : "",
                  formatDates(item.startDate, item.endDate)
                ]);
                return (
                  <li key={`${title}-${index}`}>
                    <strong>{title}</strong>
                    {subtitle && <span>{subtitle}</span>}
                    {item.details && <p>{item.details}</p>}
                  </li>
                );
              })}
            </ul>
          )}
        </article>

        <article className="evidence-profile-card">
          <div className="evidence-card-heading">
            <span className="evidence-card-icon"><BriefcaseBusiness size={17} /></span>
            <h3>Experience</h3>
          </div>
          {experience.length === 0 ? (
            <p className="evidence-empty">No work experience entries were extracted.</p>
          ) : (
            <ul className="evidence-entry-list">
              {experience.map((item, index) => {
                const title = joinMeta([item.jobTitle, item.company], " at ") || item.company || item.jobTitle || "Experience entry";
                const subtitle = joinMeta([item.location, formatDates(item.startDate, item.endDate)]);
                return (
                  <li key={`${title}-${index}`}>
                    <strong>{title}</strong>
                    {subtitle && <span>{subtitle}</span>}
                    {item.highlights?.length > 0 && (
                      <ul className="evidence-highlights">
                        {item.highlights.map((highlight, highlightIndex) => (
                          <li key={`${highlight}-${highlightIndex}`}>{highlight}</li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </article>

        <article className="evidence-profile-card">
          <div className="evidence-card-heading">
            <span className="evidence-card-icon"><FolderKanban size={17} /></span>
            <h3>Projects</h3>
          </div>
          {projects.length === 0 ? (
            <p className="evidence-empty">No projects were extracted.</p>
          ) : (
            <ul className="evidence-entry-list">
              {projects.map((item, index) => (
                <li key={`${item.name || "project"}-${index}`}>
                  <strong>{item.name || "Project"}</strong>
                  {item.description && <p>{item.description}</p>}
                  {item.technologies?.length > 0 && (
                    <div className="evidence-inline-chips">
                      {item.technologies.map((technology) => (
                        <span key={technology}>{technology}</span>
                      ))}
                    </div>
                  )}
                  {item.highlights?.length > 0 && (
                    <ul className="evidence-highlights">
                      {item.highlights.map((highlight, highlightIndex) => (
                        <li key={`${highlight}-${highlightIndex}`}>{highlight}</li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </article>

        <article className="evidence-profile-card">
          <div className="evidence-card-heading">
            <span className="evidence-card-icon"><Award size={17} /></span>
            <h3>Certifications</h3>
          </div>
          {certifications.length === 0 ? (
            <p className="evidence-empty">No certifications were extracted.</p>
          ) : (
            <ul className="evidence-entry-list">
              {certifications.map((item, index) => (
                <li key={`${item.name}-${index}`}>
                  <strong>{item.name}</strong>
                  {joinMeta([item.issuer, item.issueDate, item.credentialId]) && (
                    <span>{joinMeta([item.issuer, item.issueDate, item.credentialId])}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </article>
      </div>
    </section>
  );
}

function ExtractedSkills({ skills }) {
  return (
    <section className="evidence-section" aria-labelledby="extracted-skills-heading">
      <div className="section-title-row">
        <div>
          <p className="section-eyebrow">EVIDENCE-BACKED PROFILE</p>
          <h2 id="extracted-skills-heading">Extracted Skills</h2>
        </div>
        <span className="evidence-inline-note">
          {skills.length} skill{skills.length === 1 ? "" : "s"} · proficiency is an AI inference
        </span>
      </div>

      {skills.length === 0 ? (
        <p className="evidence-empty evidence-empty-card">No skills were extracted from this resume.</p>
      ) : (
        <div className="evidence-skill-grid">
          {skills.map((skill) => (
            <article className="evidence-skill-card" key={`${skill.category}-${skill.name}`}>
              <div className="evidence-skill-heading">
                <h3>{skill.name}</h3>
                <span className="evidence-category">{CATEGORY_LABELS[skill.category] ?? skill.category}</span>
              </div>
              <div className="evidence-skill-meta">
                <span className="evidence-level">
                  {formatLevel(skill.estimatedProficiency?.level)} · {skill.estimatedProficiency?.score ?? 0}%
                </span>
                <span className="evidence-inference-tag">Inferred proficiency</span>
                <span className="evidence-confidence">Confidence {formatConfidence(skill.confidence)}</span>
              </div>
              <blockquote className="evidence-quote">
                &ldquo;{skill.evidence}&rdquo;
                {skill.evidenceLocation && <cite> — {skill.evidenceLocation}</cite>}
              </blockquote>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function JobRequirements({ job }) {
  if (!job) return null;

  return (
    <section className="evidence-section" aria-labelledby="job-requirements-heading">
      <div className="section-title-row">
        <div>
          <p className="section-eyebrow">JOB DESCRIPTION ANALYSIS</p>
          <h2 id="job-requirements-heading">Role Requirements</h2>
        </div>
        {job.title && (
          <span className="evidence-role-badge">
            <Target size={15} />
            {job.title}
          </span>
        )}
      </div>

      <div className="evidence-job-grid">
        <article className="evidence-job-card">
          <h3>Required skills</h3>
          {job.requiredSkills?.length > 0 ? (
            <ul className="evidence-chip-list">
              {job.requiredSkills.map((skill) => (
                <li key={skill.name} title={skill.evidenceFromJob || undefined}>{skill.name}</li>
              ))}
            </ul>
          ) : (
            <p className="evidence-empty">No required skills were extracted.</p>
          )}
        </article>

        <article className="evidence-job-card">
          <h3>Preferred skills</h3>
          {job.preferredSkills?.length > 0 ? (
            <ul className="evidence-chip-list evidence-chip-list-preferred">
              {job.preferredSkills.map((skill) => (
                <li key={skill.name} title={skill.evidenceFromJob || undefined}>{skill.name}</li>
              ))}
            </ul>
          ) : (
            <p className="evidence-empty">No preferred skills were listed.</p>
          )}
        </article>

        <article className="evidence-job-card">
          <h3>Responsibilities</h3>
          <TextList items={job.responsibilities} emptyMessage="No responsibilities were extracted." />
        </article>

        <article className="evidence-job-card">
          <h3>Qualifications</h3>
          <TextList items={job.qualifications} emptyMessage="No qualifications were extracted." />
        </article>

        <article className="evidence-job-card">
          <h3>Experience requirements</h3>
          <TextList items={job.experienceRequirements} emptyMessage="No experience requirements were extracted." />
        </article>

        <article className="evidence-job-card">
          <h3>Education requirements</h3>
          <TextList items={job.educationRequirements} emptyMessage="No education requirements were extracted." />
        </article>
      </div>

      {job.description && (
        <details className="evidence-jd">
          <summary>Original job description</summary>
          <p>{job.description}</p>
        </details>
      )}
    </section>
  );
}

export default function AnalysisEvidence({ analysis }) {
  if (!analysis) return null;
  const skills = analysis.resume?.extractedSkills ?? [];

  return (
    <div className="evidence-wrapper">
      <ExtractedSkills skills={skills} />
      <ResumeProfileDetails resume={analysis.resume ?? {}} />
      <JobRequirements job={analysis.job} />
    </div>
  );
}
