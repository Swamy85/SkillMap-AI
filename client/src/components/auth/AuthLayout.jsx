import { ArrowLeft, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import Brand from "../Brand";
import "../../styles/auth.css";

export default function AuthLayout({ children }) {
  return (
    <main className="auth-page">
      <header className="auth-topbar">
        <Link className="analysis-back" to="/" aria-label="Back to Skill Map home">
          <ArrowLeft size={22} />
          <Brand interactive={false} />
        </Link>
        <span className="auth-topbar-note">
          <ShieldCheck size={16} aria-hidden="true" />
          Secure account access
        </span>
      </header>

      <section className="auth-content">
        <div className="auth-card">{children}</div>
        <p className="auth-privacy-note">
          <ShieldCheck size={15} aria-hidden="true" />
          Saved analyses store the analysis result and file details, never your uploaded resume file bytes.
        </p>
      </section>
    </main>
  );
}
