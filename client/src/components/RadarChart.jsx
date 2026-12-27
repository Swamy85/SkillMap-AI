const skills = ["Programming", "Frontend", "Backend", "Database", "Cloud", "Tools"];
const values = [0.78, 0.67, 0.82, 0.61, 0.73, 0.57];
const center = { x: 150, y: 143 };
const radius = 105;

function pointAt(index, value = 1) {
  const angle = (-Math.PI / 2) + (index * Math.PI * 2) / skills.length;
  return `${center.x + Math.cos(angle) * radius * value},${center.y + Math.sin(angle) * radius * value}`;
}

export default function RadarChart() {
  const polygon = values.map((value, index) => pointAt(index, value)).join(" ");

  return (
    <svg className="radar-chart" viewBox="0 0 300 290" role="img" aria-labelledby="radar-title radar-desc">
      <title id="radar-title">Skill level radar chart</title>
      <desc id="radar-desc">A six-axis chart showing strengths in programming, frontend, backend, database, cloud, and tools.</desc>
      {[1, 0.75, 0.5, 0.25].map((scale) => (
        <polygon key={scale} points={skills.map((_, index) => pointAt(index, scale)).join(" ")} className="radar-grid" />
      ))}
      {skills.map((_, index) => {
        const [x2, y2] = pointAt(index).split(",");
        return <line key={index} x1={center.x} y1={center.y} x2={x2} y2={y2} className="radar-axis" />;
      })}
      <polygon points={polygon} className="radar-area" />
      <polygon points={polygon} className="radar-outline" />
      {values.map((value, index) => {
        const [cx, cy] = pointAt(index, value).split(",");
        return <circle key={skills[index]} cx={cx} cy={cy} r="5.5" className="radar-point" />;
      })}
      {skills.map((label, index) => {
        const [x, y] = pointAt(index, 1.22).split(",").map(Number);
        const anchor = x < 120 ? "end" : x > 180 ? "start" : "middle";
        return <text key={label} x={x} y={y + 4} textAnchor={anchor} className="radar-label">{label}</text>;
      })}
    </svg>
  );
}
