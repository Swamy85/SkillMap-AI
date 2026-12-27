import { SKILL_RADAR_AXES as CATEGORIES } from "../../utils/buildDashboardData";

const CENTER = { x: 220, y: 165 };
const RADIUS = 104;

function pointAt(index, value = 100, radius = RADIUS) {
  const angle = -Math.PI / 2 + (index * Math.PI * 2) / CATEGORIES.length;
  return [CENTER.x + Math.cos(angle) * radius * value / 100, CENTER.y + Math.sin(angle) * radius * value / 100];
}

function pointsFor(values) {
  return values.map((value, index) => pointAt(index, Math.max(0, Math.min(100, value ?? 0))).map((number) => number.toFixed(1)).join(",")).join(" ");
}

export default function SkillRadarChart({ candidateSeries = [], requirementSeries = null, mode, isSample = false }) {
  const hasRequirements = Boolean(requirementSeries) && mode === "job";
  const subtitle = isSample
    ? (hasRequirements ? "Sample profile compared with role requirements" : "Illustrative skill profile across six areas")
    : (hasRequirements ? "Estimated proficiency profile compared with role demand" : "Estimated proficiency profile across six areas (inferred)");

  return (
    <section className="dashboard-panel radar-panel" aria-labelledby="radar-heading">
      <div className="panel-heading">
        <div><h2 id="radar-heading">Skill Profile</h2><p>{subtitle}</p></div>
        <span className="chart-sample-tag">{isSample ? "Sample data" : "AI estimates · inferred"}</span>
      </div>
      <div className="radar-chart-frame">
        <svg className="results-radar" viewBox="0 0 440 340" role="img" aria-labelledby="skill-radar-title skill-radar-desc">
          <title id="skill-radar-title">{isSample ? "Sample skill profile radar chart" : "Estimated skill profile radar chart"}</title>
          <desc id="skill-radar-desc">A six-axis chart with categories {CATEGORIES.join(", ")}.</desc>
          {[100, 75, 50, 25].map((scale) => <polygon key={scale} className="results-radar-grid" points={CATEGORIES.map((_, index) => pointAt(index, scale)).map(([x, y]) => `${x},${y}`).join(" ")} />)}
          {CATEGORIES.map((_, index) => {
            const [x, y] = pointAt(index);
            return <line key={index} className="results-radar-axis" x1={CENTER.x} y1={CENTER.y} x2={x} y2={y} />;
          })}
          {hasRequirements && <polygon className="results-radar-area requirements-area" points={pointsFor(requirementSeries)} />}
          <polygon className="results-radar-area candidate-area" points={pointsFor(candidateSeries)} />
          {hasRequirements && <polygon className="results-radar-line requirements-line" points={pointsFor(requirementSeries)} />}
          <polygon className="results-radar-line candidate-line" points={pointsFor(candidateSeries)} />
          {candidateSeries.map((value, index) => {
            const [cx, cy] = pointAt(index, value);
            return <circle className="candidate-point" key={CATEGORIES[index]} cx={cx} cy={cy} r="4.5" />;
          })}
          {CATEGORIES.map((label, index) => {
            const [x, y] = pointAt(index, 122);
            return <text key={label} className="results-radar-label" x={x} y={y + 4} textAnchor={x < CENTER.x - 25 ? "end" : x > CENTER.x + 25 ? "start" : "middle"}>{label}</text>;
          })}
        </svg>
      </div>
      <div className="chart-legend" aria-label="Chart series">
        <span><i className="legend-candidate" />Candidate profile</span>
        {hasRequirements && <span><i className="legend-requirement" />Role requirements</span>}
      </div>
    </section>
  );
}
