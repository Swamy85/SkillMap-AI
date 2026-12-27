import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  FileText,
  History,
  ListChecks,
  ShieldCheck,
  Target,
  TrendingUp,
  Upload,
  UserPlus
} from "lucide-react";
import { Link } from "react-router-dom";
import Brand from "../components/Brand";
import DashboardIllustration from "../components/DashboardIllustration";
import Navbar from "../components/Navbar";
import "../styles/landing.css";

const features = [
  {
    title: "Resume Analysis",
    description:
      "Upload a PDF, DOC, or DOCX resume and get an AI-powered breakdown of your current skills, strengths, and areas to improve.",
    icon: FileText
  },
  {
    title: "Job-Based Analysis",
    description:
      "Paste a job description to compare your resume against the role and see which skills are matched, partial, or missing.",
    icon: Target
  },
  {
    title: "Personalized Roadmap",
    description:
      "Turn your skill gaps into a phased learning roadmap with clear objectives, a practice project, and estimated hours for every step.",
    icon: ListChecks
  },
  {
    title: "Progress Tracking",
    description:
      "Check off roadmap steps as you learn and watch your progress update across each saved analysis.",
    icon: TrendingUp
  },
  {
    title: "Saved History",
    description:
      "Reopen past Skill Maps and roadmaps any time, or regenerate a roadmap when your goals change.",
    icon: History
  },
  {
    title: "Private by Design",
    description:
      "Your resume is processed in memory. Saved analyses keep only the structured results and file details, never your file bytes.",
    icon: ShieldCheck
  }
];

const steps = [
  {
    title: "Create your account",
    description:
      "Sign up with your email so your analyses, roadmaps, and progress stay saved to your profile.",
    icon: UserPlus
  },
  {
    title: "Choose a mode and upload",
    description:
      "Pick Resume Analysis or Job-Based Analysis, upload your resume, and add a job description when targeting a role.",
    icon: Upload
  },
  {
    title: "Get your Skill Map",
    description:
      "The AI extracts your skills and shows what you have matched, what to improve, and what is missing.",
    icon: BarChart3
  },
  {
    title: "Follow your roadmap",
    description:
      "Work through your personalized step-by-step learning roadmap and mark steps complete as you go.",
    icon: ListChecks
  }
];

const analysisHighlights = [
  "Matched skills from your resume",
  "Skills to improve and missing skills",
  "Skill match percentage for a role",
  "Phased learning roadmap with projects"
];

export default function LandingPage() {
  return (
    <div className="site-shell">
      <Navbar />
      <main>
        <section className="hero page-width" id="home" aria-labelledby="hero-heading">
          <div className="hero-copy">
            <div className="eyebrow"><span className="eyebrow-icon"><BarChart3 size={14} /></span>AI-Powered Skill Analysis</div>
            <h1 id="hero-heading">Map Your Skills.<br />Find the Gaps.<br /><span>Grow Faster.</span></h1>
            <p className="hero-description">Analyze your resume, compare with job requirements, and get a clear, personalized learning roadmap.</p>
            <div className="feature-points">
              <span><CheckCircle2 size={20} />Resume Analysis</span>
              <span><CheckCircle2 size={20} />Job-Based Analysis</span>
            </div>
            <div className="hero-action">
              <Link className="primary-button" to="/login" state={{ from: "/analyze" }}>
                Analyze My Skills <ArrowRight size={20} />
              </Link>
              <span className="action-caption">
                Sign in or create an account to start your analysis
              </span>
            </div>
          </div>
          <DashboardIllustration />
        </section>

        <section className="landing-section features-section page-width" id="features" aria-labelledby="features-heading">
          <div className="section-heading">
            <p className="section-kicker">FEATURES</p>
            <h2 id="features-heading">Everything you need to close your skill gaps</h2>
            <p>From your first upload to your final roadmap step, Skill Map keeps your skill analysis practical and easy to act on.</p>
          </div>

          <div className="features-grid">
            {features.map((feature) => {
              const Icon = feature.icon;
              return (
                <article className="feature-card" key={feature.title}>
                  <span className="feature-icon" aria-hidden="true">
                    <Icon size={22} />
                  </span>
                  <h3>{feature.title}</h3>
                  <p>{feature.description}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="landing-section how-section" id="how-it-works" aria-labelledby="how-heading">
          <div className="page-width">
            <div className="section-heading">
              <p className="section-kicker">HOW IT WORKS</p>
              <h2 id="how-heading">From resume to roadmap in four steps</h2>
              <p>You stay in control at every step, from the file you upload to the roadmap steps you complete.</p>
            </div>

            <ol className="steps-grid">
              {steps.map((step, index) => {
                const Icon = step.icon;
                return (
                  <li className="step-card" key={step.title}>
                    <div className="step-top">
                      <span className="step-number">{String(index + 1).padStart(2, "0")}</span>
                      <span className="step-icon" aria-hidden="true">
                        <Icon size={20} />
                      </span>
                    </div>
                    <h3>{step.title}</h3>
                    <p>{step.description}</p>
                  </li>
                );
              })}
            </ol>

            <div className="how-cta">
              <Link className="primary-button" to="/login" state={{ from: "/analyze" }}>
                Start your analysis <ArrowRight size={20} />
              </Link>
              <span className="how-cta-caption">Free to start with a resume upload</span>
            </div>
          </div>
        </section>

        <section className="landing-section about-section page-width" id="about" aria-labelledby="about-heading">
          <div className="about-panel">
            <div className="about-copy">
              <p className="section-kicker">ABOUT SKILL MAP</p>
              <h2 id="about-heading">Make your next move with confidence.</h2>
              <p>
                Skill Map AI helps you understand where your skills stand today and what to learn next.
                Every analysis is grounded in your resume and, when you choose job-based analysis, the
                role you are targeting — so your roadmap reflects real gaps instead of guesswork.
              </p>
              <ul className="about-points">
                <li><CheckCircle2 size={16} aria-hidden="true" />Built from the skills found in your own resume</li>
                <li><CheckCircle2 size={16} aria-hidden="true" />No fabricated skills, roadmap steps, or resources</li>
                <li><CheckCircle2 size={16} aria-hidden="true" />Saved history with progress tracking on every roadmap</li>
              </ul>
              <div className="about-actions">
                <Link className="primary-button" to="/login" state={{ from: "/analyze" }}>
                  Analyze My Skills <ArrowRight size={20} />
                </Link>
                <Link className="about-secondary-link" to="/register">
                  Create an account <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>
            </div>

            <aside className="about-card" aria-labelledby="about-card-heading">
              <h3 id="about-card-heading">Inside every analysis</h3>
              <p>What you get after uploading your resume.</p>
              <ul className="about-card-list">
                {analysisHighlights.map((highlight) => (
                  <li key={highlight}>
                    <CheckCircle2 size={15} aria-hidden="true" />
                    {highlight}
                  </li>
                ))}
              </ul>
            </aside>
          </div>
        </section>
      </main>
      <footer className="site-footer">
        <div className="page-width footer-main">
          <div className="footer-brand-column">
            <Brand footer />
            <p className="footer-tagline">
              Map your skills, find the gaps, and follow a personalized learning roadmap built from your resume and target role.
            </p>
          </div>

          <nav className="footer-column" aria-label="Landing page sections">
            <h2>Explore</h2>
            <ul>
              <li><a href="#home">Home</a></li>
              <li><a href="#features">Features</a></li>
              <li><a href="#how-it-works">How It Works</a></li>
              <li><a href="#about">About</a></li>
            </ul>
          </nav>

          <nav className="footer-column" aria-label="Get started">
            <h2>Get started</h2>
            <ul>
              <li><Link to="/login" state={{ from: "/analyze" }}>Start an analysis</Link></li>
              <li><Link to="/login">Sign in</Link></li>
              <li><Link to="/register">Create an account</Link></li>
            </ul>
          </nav>
        </div>

        <div className="page-width footer-bottom">
          <p>© {new Date().getFullYear()} Skill Map. All rights reserved.</p>
          <p>Make your next move with confidence.</p>
        </div>
      </footer>
    </div>
  );
}
