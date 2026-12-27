import { useState } from "react";
import { AlertCircle, ArrowRight, LoaderCircle, Lock, LogIn, Mail } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import AuthInput from "../components/auth/AuthInput";
import AuthLayout from "../components/auth/AuthLayout";
import { useAuth } from "../hooks/useAuth";
import { getSafeRedirect } from "../utils/safeRedirect";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateLogin({ email, password }) {
  const errors = {};
  const trimmedEmail = email.trim();

  if (!trimmedEmail) errors.email = "Email is required.";
  else if (!EMAIL_PATTERN.test(trimmedEmail)) errors.email = "Enter a valid email address.";

  if (!password) errors.password = "Password is required.";

  return errors;
}

export default function LoginPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { login } = useAuth();
  const redirectTarget = getSafeRedirect(location.state?.from);

  const [values, setValues] = useState({
    email: typeof location.state?.email === "string" ? location.state.email : "",
    password: ""
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function updateField(field) {
    return (event) => {
      const { value } = event.target;
      setValues((current) => ({ ...current, [field]: value }));
      setFieldErrors((current) => (current[field] ? { ...current, [field]: undefined } : current));
      if (formError) setFormError("");
    };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;

    const errors = validateLogin(values);
    setFieldErrors(errors);
    if (Object.values(errors).some(Boolean)) return;

    setSubmitting(true);
    setFormError("");

    try {
      await login({ email: values.email.trim(), password: values.password });
      navigate(redirectTarget, { replace: true });
    } catch (error) {
      setFormError(error?.message || "Could not sign in. Please check your connection and try again.");
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <p className="auth-kicker">WELCOME BACK</p>
      <h1 className="auth-heading">Sign in to your account</h1>
      <p className="auth-subtitle">
        Save your analyses, reopen your Skill Maps and learning roadmaps, and keep your progress in one place.
      </p>

      {formError ? (
        <div className="auth-error" role="alert">
          <AlertCircle size={19} aria-hidden="true" />
          <span>{formError}</span>
        </div>
      ) : null}

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <AuthInput
          id="login-email"
          label="Email"
          type="email"
          name="email"
          icon={Mail}
          value={values.email}
          onChange={updateField("email")}
          error={fieldErrors.email}
          placeholder="you@example.com"
          autoComplete="email"
          autoFocus
          disabled={submitting}
          required
        />

        <AuthInput
          id="login-password"
          label="Password"
          type="password"
          name="password"
          icon={Lock}
          value={values.password}
          onChange={updateField("password")}
          error={fieldErrors.password}
          placeholder="Enter your password"
          autoComplete="current-password"
          disabled={submitting}
          required
        />

        <button className="auth-submit" type="submit" disabled={submitting}>
          {submitting ? (
            <>
              <LoaderCircle className="auth-spinner" size={18} aria-hidden="true" />
              Signing in…
            </>
          ) : (
            <>
              <LogIn size={18} aria-hidden="true" />
              Sign in
            </>
          )}
        </button>
      </form>

      <p className="auth-switch">
        New to Skill Map?{" "}
        <Link to="/register" state={{ from: location.state?.from }}>
          Create an account <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </p>
    </AuthLayout>
  );
}
