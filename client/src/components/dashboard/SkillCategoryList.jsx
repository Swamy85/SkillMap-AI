import { Check, Sparkles, TrendingUp, X } from "lucide-react";

function getEmptyMessage(key, mode, isSample) {
  if (isSample) return "No job requirements were compared.";
  if (mode === "resume") {
    return key === "improvement"
      ? "No lower-proficiency skills were identified."
      : "No skills were extracted.";
  }
  if (key === "matched") return "No required skills were matched.";
  if (key === "improvement") return "No preferred-skill gaps or low-proficiency matches.";
  return "No required skills are missing from the resume.";
}

export default function SkillCategoryList({ categories = {}, mode, isSample = false }) {
  const groups = mode === "job"
    ? [
        { key: "matched", title: "Matched Skills", description: isSample ? "Sample skills shown in both the profile and role requirements." : "Required skills that also appear in your resume.", icon: Check, tone: "matched" },
        { key: "improvement", title: "Skills to Improve", description: isSample ? "Sample skills that could use stronger proficiency or evidence." : "Preferred skills not shown in your resume, plus matched skills with lower estimated proficiency.", icon: TrendingUp, tone: "improvement" },
        { key: "missing", title: "Missing Skills", description: isSample ? "Sample role requirements not shown in the sample profile." : "Required skills from the job description that were not found in your resume.", icon: X, tone: "missing" },
      ]
    : [
        { key: "strengths", title: "Profile Strengths", description: isSample ? "Illustrative strengths from the sample profile." : "Skills with stronger proficiency estimates and confidence.", icon: Sparkles, tone: "matched" },
        { key: "improvement", title: "Growth Areas", description: isSample ? "Illustrative areas for further practice." : "Extracted skills with lower estimated proficiency or confidence.", icon: TrendingUp, tone: "improvement" },
      ];

  return (
    <section className="categories-section" aria-labelledby="categories-heading">
      <div className="section-title-row"><div><p className="section-eyebrow">SKILL BREAKDOWN</p><h2 id="categories-heading">What to focus on</h2></div><span className="sample-inline-label">{isSample ? "Example categories" : "From your analysis"}</span></div>
      <div className={`category-grid${mode === "resume" ? " category-grid-resume" : ""}`}>
        {groups.map(({ key, title, description, icon: Icon, tone }) => (
          <article className={`category-card category-${tone}`} key={key}>
            <div className="category-card-heading"><span className="category-icon"><Icon size={17} strokeWidth={2.7} /></span><h3>{title}</h3></div>
            <p>{description}</p>
            <ul>{(categories[key] ?? []).map((skill) => <li key={skill}>{skill}</li>)}</ul>
            {!(categories[key]?.length) && <span className="no-category-skills">{getEmptyMessage(key, mode, isSample)}</span>}
          </article>
        ))}
      </div>
    </section>
  );
}
