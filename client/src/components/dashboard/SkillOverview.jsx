export default function SkillOverview({ skills = [], isSample = false }) {
  return (
    <section className="dashboard-panel overview-panel" aria-labelledby="overview-heading">
      <div className="panel-heading">
        <div><h2 id="overview-heading">Skill Overview</h2><p>{isSample ? "Illustrative proficiency levels" : "Estimated proficiency from resume evidence"}</p></div>
      </div>
      {skills.length === 0 ? (
        <p className="overview-empty">No skills with an estimated proficiency were extracted.</p>
      ) : (
        <ul className="overview-list">
          {skills.map(({ name, value }) => (
            <li className="overview-row" key={name}>
              <span className="overview-skill-name">{name}</span>
              <span className="overview-track" role="meter" aria-label={`${name} ${isSample ? "sample" : "estimated"} proficiency`} aria-valuemin="0" aria-valuemax="100" aria-valuenow={value}><span style={{ width: `${Math.max(0, Math.min(value, 100))}%` }} /></span>
              <strong>{value}%</strong>
            </li>
          ))}
        </ul>
      )}
      <p className="overview-disclaimer">{isSample ? "Sample preview only. Values are not calculated from your resume." : "Proficiency values are AI inferences based on resume evidence, not verified assessments."}</p>
    </section>
  );
}
