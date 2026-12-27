import { Award, CheckCircle2, CircleDashed, CircleHelp, Target, TrendingUp } from "lucide-react";

export default function SkillSummaryCards({ data, mode, isSample = false }) {
  const cards = mode === "job"
    ? [
        { label: "Skill Match", value: data.skillMatch == null ? "—" : `${data.skillMatch}%`, note: isSample ? "Against sample role" : "Required skills evidenced in resume", icon: Target, tone: "green" },
        { label: "Matched Skills", value: data.matchedCount ?? "—", note: isSample ? "Resume and role overlap" : "Required skills found in resume", icon: CheckCircle2, tone: "green" },
        { label: "Skills to Improve", value: data.improvementCount ?? "—", note: isSample ? "Room to grow" : "Low-proficiency or preferred gaps", icon: TrendingUp, tone: "amber" },
        { label: "Missing Skills", value: data.missingCount ?? "—", note: isSample ? "Not shown in sample" : "Required skills not found in resume", icon: CircleHelp, tone: "muted" },
      ]
    : [
        { label: "Skill Areas", value: data.skillOverview?.length ?? "—", note: isSample ? "In this sample profile" : "Top extracted skills shown", icon: Target, tone: "green" },
        { label: "Profile Strengths", value: data.categories?.strengths?.length ?? "—", note: isSample ? "Sample strengths" : "Stronger evidence and proficiency", icon: Award, tone: "green" },
        { label: "Growth Areas", value: data.improvementCount ?? "—", note: isSample ? "Sample recommendations" : "Lower estimated proficiency", icon: TrendingUp, tone: "amber" },
        { label: "Job Match", value: "—", note: "No role comparison", icon: CircleDashed, tone: "muted" },
      ];

  return (
    <section className="dashboard-summary-grid" aria-label="Skill summary">
      {cards.map(({ label, value, note, icon: Icon, tone }) => (
        <article className={`summary-card summary-${tone}`} key={label}>
          <div className="summary-card-top"><span>{label}</span><span className="summary-icon"><Icon size={18} strokeWidth={2.2} /></span></div>
          <strong className="summary-value">{value}</strong>
          <span className="summary-note">{note}</span>
        </article>
      ))}
    </section>
  );
}
