import { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";

/**
 * Shared labelled input for the auth forms. Password fields include a
 * show/hide toggle, and error/hint text is wired up with aria attributes.
 */
export default function AuthInput({
  id,
  label,
  type = "text",
  icon: Icon,
  value,
  onChange,
  error,
  hint,
  ...rest
}) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const [showPassword, setShowPassword] = useState(false);
  const isPassword = type === "password";
  const inputType = isPassword && showPassword ? "text" : type;

  const describedBy =
    [error ? `${inputId}-error` : null, hint ? `${inputId}-hint` : null].filter(Boolean).join(" ") || undefined;

  return (
    <div className={`auth-field${error ? " has-error" : ""}`}>
      <label htmlFor={inputId}>{label}</label>
      <div className="auth-input-wrap">
        {Icon ? <Icon className="auth-input-icon" size={18} aria-hidden="true" /> : null}
        <input
          id={inputId}
          type={inputType}
          value={value}
          onChange={onChange}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={describedBy}
          {...rest}
        />
        {isPassword ? (
          <button
            type="button"
            className="auth-password-toggle"
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
            onClick={() => setShowPassword((visible) => !visible)}
            disabled={rest.disabled}
          >
            {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
          </button>
        ) : null}
      </div>
      {hint ? (
        <p className="auth-field-hint" id={`${inputId}-hint`}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p className="auth-field-error" id={`${inputId}-error`} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
