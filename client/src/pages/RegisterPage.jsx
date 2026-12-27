import { useState } from "react";
import { AlertCircle, ArrowRight, LoaderCircle, Lock, Mail, User, UserPlus } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import AuthInput from "../components/auth/AuthInput";
import AuthLayout from "../components/auth/AuthLayout";
import { useAuth } from "../hooks/useAuth";
import { getSafeRedirect } from "../utils/safeRedirect";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function byteLength(value) {
  return new TextEncoder().encode(value).length;
}

function validateRegistration({ name, email, password, confirmPassword }) {
  const errors = {};
  const trimmedName = name.trim();
  const trimmedEmail = email.trim();

  if (!trimmedName) errors.name = "Name is required.";
  else if (trimmedName.length < 2) errors.name = "Name must be at least 2 characters.";
  else if (trimmedName.length > 80) errors.name = "Name must be at most 80 characters.";

  if (!trimmedEmail) errors.email = "Email is required.";
  else if (trimmedEmail.length > 254) errors.email = "Email is too long.";
  else if (!EMAIL_PATTERN.test(trimmedEmail)) errors.email = "Enter a valid email address.";

  if (!password) errors.password = "Password is required.";
  else if (password.length < 8) errors.password = "Password must be at least 8 characters.";
  else if (password.length > 72 || byteLength(password) > 72) {
    errors.password = "Password must be at most 72 characters.";
  }

  if (confirmPassword !== password) errors.confirmPassword = "Passwords do not match.";

  return errors;
}

export default function RegisterPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { register } = useAuth();
  const redirectTarget = getSafeRedirect(location.state?.from);

  const [values, setValues] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: ""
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

    const errors = validateRegistration(values);
    setFieldErrors(errors);
    if (Object.values(errors).some(Boolean)) return;

    setSubmitting(true);
    setFormError("");

    try {
      await register({
        name: values.name.trim(),
        email: values.email.trim(),
        password: values.password
      });
      navigate(redirectTarget, { replace: true });
    } catch (error) {
      if (error?.code === "EMAIL_ALREADY_REGISTERED") {
        setFieldErrors({ email: error.message });
      } else {
        setFormError(error?.message || "Could not create your account. Please check your connection and try again.");
      }
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <p className="auth-kicker">CREATE YOUR ACCOUNT</p>
      <h1 className="auth-heading">Start saving your analyses</h1>
      <p className="auth-subtitle">
        A free account keeps your Skill Maps and generated learning roadmaps ready whenever you come back.
      </p>

      {formError ? (
        <div className="auth-error" role="alert">
          <AlertCircle size={19} aria-hidden="true" />
          <span>{formError}</span>
        </div>
      ) : null}

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <AuthInput
          id="register-name"
          label="Full name"
          type="text"
          name="name"
          icon={User}
          value={values.name}
          onChange={updateField("name")}
          error={fieldErrors.name}
          placeholder="Jane Doe"
          autoComplete="name"
          autoFocus
          disabled={submitting}
          required
        />

        <AuthInput
          id="register-email"
          label="Email"
          type="email"
          name="email"
          icon={Mail}
          value={values.email}
          onChange={updateField("email")}
          error={fieldErrors.email}
          placeholder="you@example.com"
          autoComplete="email"
          disabled={submitting}
          required
        />

        <AuthInput
          id="register-password"
          label="Password"
          type="password"
          name="password"
          icon={Lock}
          value={values.password}
          onChange={updateField("password")}
          error={fieldErrors.password}
          hint="Use 8 to 72 characters."
          placeholder="Create a password"
          autoComplete="new-password"
          disabled={submitting}
          required
        />

        <AuthInput
          id="register-confirm-password"
          label="Confirm password"
          type="password"
          name="confirmPassword"
          icon={Lock}
          value={values.confirmPassword}
          onChange={updateField("confirmPassword")}
          error={fieldErrors.confirmPassword}
          placeholder="Re-enter your password"
          autoComplete="new-password"
          disabled={submitting}
          required
        />

        <button className="auth-submit" type="submit" disabled={submitting}>
          {submitting ? (
            <>
              <LoaderCircle className="auth-spinner" size={18} aria-hidden="true" />
              Creating account…
            </>
          ) : (
            <>
              <UserPlus size={18} aria-hidden="true" />
              Create account
            </>
          )}
        </button>
      </form>

      <p className="auth-switch">
        Already have an account?{" "}
        <Link to="/login" state={{ from: location.state?.from }}>
          Sign in <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </p>
    </AuthLayout>
  );
}
