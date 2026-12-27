import { BarChart3 } from "lucide-react";

export default function Brand({ footer = false, interactive = true }) {
  const Tag = interactive ? "a" : "span";
  return (
    <Tag className={`brand${footer ? " brand-footer" : ""}`} {...(interactive ? { href: "#home", "aria-label": "Skill Map home" } : {})}>
      <span className="brand-mark" aria-hidden="true"><BarChart3 size={30} strokeWidth={3} /></span>
      <span>Skill Map</span>
    </Tag>
  );
}
