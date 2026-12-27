import { BarChart3, Check } from "lucide-react";
import RadarChart from "./RadarChart";

export default function DashboardIllustration() {
  return (
    <div className="visual-wrap" aria-label="Illustration of a Skill Map analysis dashboard">
      <div className="visual-glow" />
      <div className="visual-ribbon ribbon-one" />
      <div className="visual-ribbon ribbon-two" />
      <div className="sparkle sparkle-one" aria-hidden="true"><i /><i /><i /></div>
      <div className="dashboard-card">
        <div className="dashboard-heading">
          <span className="dashboard-logo"><BarChart3 size={27} strokeWidth={3} /></span>
          <h2>My Skill Map</h2>
          <span className="dashboard-menu" aria-hidden="true">•••</span>
        </div>
        <div className="dashboard-body">
          <div className="chart-wrap"><RadarChart /></div>
          <div className="dashboard-results">
            <div className="match-box"><span>Skill Match</span><strong>78%</strong></div>
            <ul className="skill-status">
              <li><span className="status-icon matched"><Check size={16} strokeWidth={3} /></span><span><strong>12</strong> Matched Skills</span></li>
              <li><span className="status-icon improve"><Check size={16} strokeWidth={3} /></span><span><strong>5</strong> Skills to Improve</span></li>
              <li><span className="status-icon missing"><Check size={16} strokeWidth={3} /></span><span><strong>3</strong> Missing Skills</span></li>
            </ul>
          </div>
        </div>
      </div>
      <div className="mini-note"><span className="mini-note-dot" />A clearer path forward</div>
    </div>
  );
}
