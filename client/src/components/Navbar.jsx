import { useEffect, useState } from "react";
import { History, LogIn, LogOut, Menu, User, UserPlus, X } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import Brand from "./Brand";

const navItems = [
  { label: "Home", href: "#home" },
  { label: "Features", href: "#features" },
  { label: "How It Works", href: "#how-it-works" },
  { label: "About", href: "#about" },
];

export default function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [active, setActive] = useState("#home");
  const { isAuthenticated, user, logout } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const sections = navItems.map(({ href }) => document.querySelector(href)).filter(Boolean);
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (visible) setActive(`#${visible.target.id}`);
    }, { rootMargin: "-25% 0px -60% 0px", threshold: [0, 0.25, 0.5] });
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  async function handleSignOut() {
    setMenuOpen(false);
    await logout();
    navigate("/");
  }

  return (
    <header className="site-header">
      <nav className="navbar page-width" aria-label="Main navigation">
        <Brand />
        <button className="menu-toggle" type="button" aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"} aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
          {menuOpen ? <X size={23} /> : <Menu size={23} />}
        </button>
        <div className={`nav-links${menuOpen ? " nav-links-open" : ""}`}>
          {navItems.map((item) => <a key={item.href} href={item.href} className={active === item.href ? "nav-link active" : "nav-link"} onClick={() => setMenuOpen(false)}>{item.label}</a>)}

          <div className="nav-auth-actions">
            {isAuthenticated ? (
              <>
                <span className="nav-user-chip" title={user?.email || undefined}>
                  <User size={15} aria-hidden="true" />
                  <span>{user?.name || user?.email}</span>
                </span>
                <Link className="nav-auth-link" to="/profile" onClick={() => setMenuOpen(false)}>
                  <User size={15} aria-hidden="true" />
                  Profile
                </Link>
                <Link className="nav-auth-link" to="/history" onClick={() => setMenuOpen(false)}>
                  <History size={15} aria-hidden="true" />
                  History
                </Link>
                <button className="nav-auth-button" type="button" onClick={handleSignOut}>
                  <LogOut size={15} aria-hidden="true" />
                  Sign out
                </button>
              </>
            ) : (
              <>
                <Link className="nav-auth-link" to="/login" onClick={() => setMenuOpen(false)}>
                  <LogIn size={15} aria-hidden="true" />
                  Sign in
                </Link>
                <Link className="nav-cta" to="/register" onClick={() => setMenuOpen(false)}>
                  <UserPlus size={15} aria-hidden="true" />
                  Create account
                </Link>
              </>
            )}
          </div>
        </div>
      </nav>
    </header>
  );
}
