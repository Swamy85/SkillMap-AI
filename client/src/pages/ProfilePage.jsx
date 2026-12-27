import { useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  History,
  KeyRound,
  LoaderCircle,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  User
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import Brand from "../components/Brand";
import AuthInput from "../components/auth/AuthInput";
import { useAuth } from "../hooks/useAuth";
import { listAnalysesRequest } from "../services/analysisApi";
import "../styles/profile.css";

const memberDateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: "long" });

function formatMemberSince(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : memberDateFormatter.format(date);
}

function getInitials(name, email) {
  const source = (name || email || "").trim();
  if (!source) return "?";

  const parts = source.split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? `${parts[0][0]}${parts[parts.length - 1][0]}` : source.slice(0, 2);
  return letters.toUpperCase();
}

function byteLength(value) {
  return new TextEncoder().encode(value).length;
}

function validatePasswordChange({ currentPassword, newPassword, confirmPassword }) {
  const errors = {};

  if (!currentPassword) errors.currentPassword = "Current password is required.";

  if (!newPassword) errors.newPassword = "New password is required.";
  else if (newPassword.length < 8) errors.newPassword = "New password must be at least 8 characters.";
  else if (newPassword.length > 72) errors.newPassword = "New password must be at most 72 characters.";
  else if (byteLength(newPassword) > 72) errors.newPassword = "New password must be at most 72 bytes.";

  if (!confirmPassword) errors.confirmPassword = "Confirm your new password.";
  else if (confirmPassword !== newPassword) errors.confirmPassword = "Passwords do not match.";

  return errors;
}

export default function ProfilePage() {
  const navigate = useNavigate();
  const { user, token, logout, clearSession, updateProfile, changePassword, deleteAccount } = useAuth();

  const [statsState, setStatsState] = useState({
    status: "loading",
    total: 0,
    roadmaps: 0,
    completedSteps: 0,
    totalSteps: 0,
    error: null
  });
  const [reloadKey, setReloadKey] = useState(0);

  const [name, setName] = useState(user?.name ?? "");
  const [nameError, setNameError] = useState("");
  const [profileError, setProfileError] = useState("");
  const [profileSaved, setProfileSaved] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const [passwordValues, setPasswordValues] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: ""
  });
  const [passwordErrors, setPasswordErrors] = useState({});
  const [passwordError, setPasswordError] = useState("");
  const [passwordChanged, setPasswordChanged] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteFieldError, setDeleteFieldError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);

  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (!token) return undefined;

    const controller = new AbortController();
    let active = true;

    listAnalysesRequest({ token, signal: controller.signal })
      .then((data) => {
        if (!active) return;
        const items = Array.isArray(data.items) ? data.items : [];
        const roadmapItems = items.filter((item) => item.hasRoadmap && item.roadmapStepCount > 0);
        const totalSteps = roadmapItems.reduce((sum, item) => sum + (Number(item.roadmapStepCount) || 0), 0);
        const completedSteps = roadmapItems.reduce((sum, item) => sum + (Number(item.roadmapCompletedCount) || 0), 0);

        setStatsState({
          status: "ready",
          total: items.length,
          roadmaps: items.filter((item) => item.hasRoadmap).length,
          completedSteps,
          totalSteps,
          error: null
        });
      })
      .catch((error) => {
        if (!active || error?.name === "AbortError") return;
        if (error?.status === 401) {
          clearSession();
          return;
        }
        setStatsState({
          status: "error",
          total: 0,
          roadmaps: 0,
          completedSteps: 0,
          totalSteps: 0,
          error: {
            message: error?.message || "Could not load your account stats. Please try again.",
            retryable: Boolean(error?.retryable)
          }
        });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [clearSession, token, reloadKey]);

  function retryStats() {
    setStatsState((current) => ({ ...current, status: "loading", error: null }));
    setReloadKey((key) => key + 1);
  }

  function handleNameChange(event) {
    setName(event.target.value);
    setNameError("");
    setProfileError("");
    setProfileSaved(false);
  }

  async function handleProfileSubmit(event) {
    event.preventDefault();
    if (savingProfile) return;

    setProfileError("");
    setProfileSaved(false);

    const trimmedName = name.trim();
    let error = "";
    if (!trimmedName) error = "Name is required.";
    else if (trimmedName.length < 2) error = "Name must be at least 2 characters.";
    else if (trimmedName.length > 80) error = "Name must be at most 80 characters.";
    setNameError(error);
    if (error) return;

    setSavingProfile(true);

    try {
      const updated = await updateProfile({ name: trimmedName });
      setName(updated.name);
      setProfileSaved(true);
    } catch (err) {
      if (err?.status === 401) return;
      if (err?.code === "INVALID_PROFILE_UPDATE") {
        setNameError(err.message || "Check your name and try again.");
      } else {
        setProfileError(err?.message || "Could not update your profile. Please try again.");
      }
    } finally {
      setSavingProfile(false);
    }
  }

  function updatePasswordField(field) {
    return (event) => {
      const { value } = event.target;
      setPasswordValues((current) => ({ ...current, [field]: value }));
      setPasswordErrors((current) => (current[field] ? { ...current, [field]: undefined } : current));
      setPasswordError("");
      setPasswordChanged(false);
    };
  }

  async function handlePasswordSubmit(event) {
    event.preventDefault();
    if (changingPassword) return;

    setPasswordError("");
    setPasswordChanged(false);

    const errors = validatePasswordChange(passwordValues);
    setPasswordErrors(errors);
    if (Object.values(errors).some(Boolean)) return;

    setChangingPassword(true);

    try {
      await changePassword({
        currentPassword: passwordValues.currentPassword,
        newPassword: passwordValues.newPassword
      });
      setPasswordValues({ currentPassword: "", newPassword: "", confirmPassword: "" });
      setPasswordChanged(true);
    } catch (err) {
      if (err?.status === 401) return;
      if (err?.code === "INVALID_CURRENT_PASSWORD") {
        setPasswordErrors((current) => ({
          ...current,
          currentPassword: err.message || "Your current password is incorrect."
        }));
      } else if (err?.code === "INVALID_PASSWORD_CHANGE") {
        setPasswordError(err.message || "Check your password details and try again.");
      } else {
        setPasswordError(err?.message || "Could not change your password. Please try again.");
      }
    } finally {
      setChangingPassword(false);
    }
  }

  function handleDeleteOpen() {
    setConfirmingDelete(true);
    setDeletePassword("");
    setDeleteFieldError("");
    setDeleteError("");
  }

  function handleDeleteCancel() {
    if (deleting) return;
    setConfirmingDelete(false);
    setDeletePassword("");
    setDeleteFieldError("");
    setDeleteError("");
  }

  function handleDeletePasswordChange(event) {
    setDeletePassword(event.target.value);
    setDeleteFieldError("");
    setDeleteError("");
  }

  async function handleDeleteSubmit(event) {
    event.preventDefault();
    if (deleting) return;

    setDeleteError("");
    if (!deletePassword) {
      setDeleteFieldError("Password is required.");
      return;
    }
    setDeleteFieldError("");
    setDeleting(true);

    try {
      await deleteAccount({ password: deletePassword });
      navigate("/", { replace: true });
    } catch (err) {
      if (err?.status === 401) return;
      if (err?.code === "INVALID_CURRENT_PASSWORD" || err?.code === "INVALID_ACCOUNT_DELETION") {
        setDeleteFieldError(err.message || "Check your password and try again.");
      } else {
        setDeleteError(err?.message || "Could not delete your account. Please try again.");
      }
    } finally {
      setDeleting(false);
    }
  }

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    await logout();
    navigate("/", { replace: true });
  }

  const memberSince = formatMemberSince(user?.createdAt);
  const overallPercent =
    statsState.totalSteps > 0 ? Math.round((statsState.completedSteps / statsState.totalSteps) * 100) : 0;
  const nameUnchanged = name.trim() === (user?.name ?? "");

  return (
    <main className="profile-page">
      <header className="profile-header">
        <Link className="profile-brand" to="/home" aria-label="Skill Map home">
          <Brand interactive={false} />
        </Link>
        <div className="profile-header-actions">
          <Link className="profile-header-link" to="/history">
            <History size={15} aria-hidden="true" />
            History
          </Link>
          <Link className="profile-header-link" to="/analyze">
            <RotateCcw size={15} aria-hidden="true" />
            New analysis
          </Link>
          <button className="profile-signout-button" type="button" onClick={handleSignOut} disabled={signingOut}>
            {signingOut ? (
              <LoaderCircle className="profile-spinner" size={15} aria-hidden="true" />
            ) : (
              <LogOut size={15} aria-hidden="true" />
            )}
            Sign out
          </button>
        </div>
      </header>

      <div className="profile-content">
        <section className="profile-intro" aria-labelledby="profile-heading">
          <p className="profile-kicker">YOUR ACCOUNT</p>
          <h1 id="profile-heading">Profile &amp; settings</h1>
          <p>Manage your account details, password, and the saved Skill Map data on this account.</p>
        </section>

        <div className="profile-layout">
          <aside className="profile-aside">
            <section className="profile-card profile-identity" aria-label="Account overview">
              <span className="profile-avatar" aria-hidden="true">{getInitials(user?.name, user?.email)}</span>
              <div className="profile-identity-copy">
                <h2>{user?.name || "Your account"}</h2>
                <p className="profile-identity-line">
                  <Mail size={14} aria-hidden="true" />
                  {user?.email}
                </p>
                {memberSince ? (
                  <p className="profile-identity-line">
                    <Clock size={14} aria-hidden="true" />
                    Member since {memberSince}
                  </p>
                ) : null}
              </div>
            </section>

            <section className="profile-card profile-activity" aria-labelledby="profile-activity-heading">
              <div className="profile-card-heading">
                <h2 id="profile-activity-heading">Your activity</h2>
                <p>Saved analyses and roadmap progress on this account.</p>
              </div>

              {statsState.status === "loading" ? (
                <div className="profile-activity-state" role="status" aria-live="polite">
                  <LoaderCircle className="profile-spinner" size={19} aria-hidden="true" />
                  <span>Loading your activity…</span>
                </div>
              ) : null}

              {statsState.status === "error" ? (
                <div className="profile-activity-state is-error" role="alert">
                  <span>{statsState.error?.message || "Could not load your account stats. Please try again."}</span>
                  {statsState.error?.retryable ? (
                    <button className="profile-retry-button" type="button" onClick={retryStats}>
                      <RefreshCw size={14} aria-hidden="true" />
                      Try again
                    </button>
                  ) : null}
                </div>
              ) : null}

              {statsState.status === "ready" ? (
                <>
                  <div className="profile-stat-grid">
                    <div className="profile-stat">
                      <span>Saved analyses</span>
                      <strong>{statsState.total}</strong>
                    </div>
                    <div className="profile-stat">
                      <span>Roadmaps generated</span>
                      <strong>{statsState.roadmaps}</strong>
                    </div>
                    <div className="profile-stat">
                      <span>Steps completed</span>
                      <strong>
                        {statsState.completedSteps}
                        <small> / {statsState.totalSteps}</small>
                      </strong>
                    </div>
                  </div>

                  {statsState.totalSteps > 0 ? (
                    <div
                      className="profile-stat-progress"
                      role="progressbar"
                      aria-label="Overall roadmap progress"
                      aria-valuemin={0}
                      aria-valuemax={statsState.totalSteps}
                      aria-valuenow={statsState.completedSteps}
                    >
                      <span style={{ width: `${overallPercent}%` }} />
                    </div>
                  ) : null}

                  <p className="profile-stat-note">
                    {statsState.totalSteps > 0
                      ? `${overallPercent}% of roadmap steps completed across saved analyses.`
                      : "Complete roadmap steps on a saved analysis to see progress here."}
                  </p>
                </>
              ) : null}
            </section>
          </aside>

          <div className="profile-main">
            <section className="profile-card" aria-labelledby="profile-details-heading">
              <div className="profile-card-heading">
                <h2 id="profile-details-heading">Account details</h2>
                <p>Update the name shown on your profile and history.</p>
              </div>

              {profileError ? (
                <div className="profile-alert is-error" role="alert">
                  <AlertCircle size={17} aria-hidden="true" />
                  <span>{profileError}</span>
                </div>
              ) : null}
              {profileSaved ? (
                <div className="profile-alert is-success" role="status">
                  <CheckCircle2 size={17} aria-hidden="true" />
                  <span>Your display name was updated.</span>
                </div>
              ) : null}

              <form className="profile-form" onSubmit={handleProfileSubmit} noValidate>
                <AuthInput
                  id="profile-name"
                  label="Display name"
                  type="text"
                  name="name"
                  icon={User}
                  value={name}
                  onChange={handleNameChange}
                  error={nameError}
                  hint="2–80 characters. Shown on your profile and history."
                  placeholder="Your name"
                  autoComplete="name"
                  disabled={savingProfile}
                  maxLength={80}
                  required
                />

                <div className="profile-readonly-field">
                  <span className="profile-readonly-label">Email address</span>
                  <span className="profile-readonly-value">
                    <Mail size={15} aria-hidden="true" />
                    {user?.email}
                  </span>
                  <p className="profile-readonly-hint">Your email is used to sign in and can&apos;t be changed here.</p>
                </div>

                <div className="profile-form-actions">
                  <button
                    className="profile-primary-button"
                    type="submit"
                    disabled={savingProfile || nameUnchanged}
                  >
                    {savingProfile ? (
                      <LoaderCircle className="profile-spinner" size={16} aria-hidden="true" />
                    ) : (
                      <Save size={16} aria-hidden="true" />
                    )}
                    {savingProfile ? "Saving…" : "Save changes"}
                  </button>
                </div>
              </form>
            </section>

            <section className="profile-card" aria-labelledby="profile-password-heading">
              <div className="profile-card-heading">
                <h2 id="profile-password-heading">Change password</h2>
                <p>Use at least 8 characters. You&apos;ll stay signed in on this device.</p>
              </div>

              {passwordChanged ? (
                <div className="profile-alert is-success" role="status">
                  <CheckCircle2 size={17} aria-hidden="true" />
                  <span>Your password was changed.</span>
                </div>
              ) : null}
              {passwordError ? (
                <div className="profile-alert is-error" role="alert">
                  <AlertCircle size={17} aria-hidden="true" />
                  <span>{passwordError}</span>
                </div>
              ) : null}

              <form className="profile-form" onSubmit={handlePasswordSubmit} noValidate>
                <AuthInput
                  id="profile-current-password"
                  label="Current password"
                  type="password"
                  name="currentPassword"
                  icon={Lock}
                  value={passwordValues.currentPassword}
                  onChange={updatePasswordField("currentPassword")}
                  error={passwordErrors.currentPassword}
                  placeholder="Enter your current password"
                  autoComplete="current-password"
                  disabled={changingPassword}
                  required
                />

                <AuthInput
                  id="profile-new-password"
                  label="New password"
                  type="password"
                  name="newPassword"
                  icon={KeyRound}
                  value={passwordValues.newPassword}
                  onChange={updatePasswordField("newPassword")}
                  error={passwordErrors.newPassword}
                  hint="8–72 characters and at most 72 bytes."
                  placeholder="Enter a new password"
                  autoComplete="new-password"
                  disabled={changingPassword}
                  required
                />

                <AuthInput
                  id="profile-confirm-password"
                  label="Confirm new password"
                  type="password"
                  name="confirmPassword"
                  icon={Lock}
                  value={passwordValues.confirmPassword}
                  onChange={updatePasswordField("confirmPassword")}
                  error={passwordErrors.confirmPassword}
                  placeholder="Re-enter your new password"
                  autoComplete="new-password"
                  disabled={changingPassword}
                  required
                />

                <div className="profile-form-actions">
                  <button className="profile-primary-button" type="submit" disabled={changingPassword}>
                    {changingPassword ? (
                      <LoaderCircle className="profile-spinner" size={16} aria-hidden="true" />
                    ) : (
                      <KeyRound size={16} aria-hidden="true" />
                    )}
                    {changingPassword ? "Changing password…" : "Change password"}
                  </button>
                </div>
              </form>
            </section>

            <section className="profile-card profile-danger" aria-labelledby="profile-danger-heading">
              <div className="profile-card-heading">
                <h2 id="profile-danger-heading">Delete account</h2>
                <p>Permanently remove your account and every saved analysis and roadmap. This cannot be undone.</p>
              </div>

              {!confirmingDelete ? (
                <button className="profile-danger-open-button" type="button" onClick={handleDeleteOpen}>
                  <Trash2 size={15} aria-hidden="true" />
                  Delete account
                </button>
              ) : (
                <form className="profile-form profile-delete-form" onSubmit={handleDeleteSubmit} noValidate>
                  <p className="profile-delete-warning">
                    <AlertTriangle size={16} aria-hidden="true" />
                    <span>
                      Confirm with your password. Your account and{" "}
                      {statsState.status === "ready"
                        ? `${statsState.total} saved ${statsState.total === 1 ? "analysis" : "analyses"}`
                        : "all saved analyses"}{" "}
                      will be permanently deleted.
                    </span>
                  </p>

                  <AuthInput
                    id="profile-delete-password"
                    label="Password"
                    type="password"
                    name="deletePassword"
                    icon={Lock}
                    value={deletePassword}
                    onChange={handleDeletePasswordChange}
                    error={deleteFieldError}
                    placeholder="Enter your password to confirm"
                    autoComplete="current-password"
                    disabled={deleting}
                    required
                  />

                  {deleteError ? (
                    <div className="profile-alert is-error" role="alert">
                      <AlertCircle size={17} aria-hidden="true" />
                      <span>{deleteError}</span>
                    </div>
                  ) : null}

                  <div className="profile-form-actions">
                    <button className="profile-danger-button" type="submit" disabled={deleting}>
                      {deleting ? (
                        <LoaderCircle className="profile-spinner" size={16} aria-hidden="true" />
                      ) : (
                        <Trash2 size={16} aria-hidden="true" />
                      )}
                      {deleting ? "Deleting account…" : "Delete account permanently"}
                    </button>
                    <button
                      className="profile-secondary-button"
                      type="button"
                      onClick={handleDeleteCancel}
                      disabled={deleting}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </section>
          </div>
        </div>

        <p className="profile-privacy-note">
          <ShieldCheck size={15} aria-hidden="true" />
          Your saved analyses store the analysis result, roadmap, and file details such as name and size — never the
          uploaded resume file itself.
        </p>
      </div>
    </main>
  );
}
