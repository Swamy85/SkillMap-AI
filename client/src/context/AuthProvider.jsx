import { useCallback, useEffect, useMemo, useState } from "react";
import {
  changePasswordRequest,
  clearStoredSession,
  deleteAccountRequest,
  getCurrentUserRequest,
  loadStoredSession,
  loginRequest,
  logoutRequest,
  registerRequest,
  saveStoredSession,
  updateProfileRequest
} from "../services/authApi";
import { AuthContext } from "./authContext";

/**
 * Holds the JWT session for the app. The token is validated against /auth/me
 * on startup; a cached user from localStorage avoids a flash of signed-out UI
 * while that check is in flight.
 */
export default function AuthProvider({ children }) {
  const [session, setSession] = useState(() => loadStoredSession());
  const [validated, setValidated] = useState(() => !loadStoredSession().token);

  useEffect(() => {
    const stored = loadStoredSession();
    if (!stored.token) return undefined;

    let active = true;

    getCurrentUserRequest({ token: stored.token })
      .then((user) => {
        if (!active) return;
        const next = { token: stored.token, user };
        saveStoredSession(next);
        setSession(next);
      })
      .catch((error) => {
        if (!active) return;
        // Only clear the session when the server explicitly rejects the token.
        // Network/server failures keep the cached session for a later request.
        if (error?.status === 401 || error?.status === 403) {
          clearStoredSession();
          setSession({ token: null, user: null });
        }
      })
      .finally(() => {
        if (active) setValidated(true);
      });

    return () => {
      active = false;
    };
  }, []);

  const applySession = useCallback((data) => {
    const next = { token: data.token, user: data.user };
    saveStoredSession(next);
    setSession(next);
    setValidated(true);
    return next.user;
  }, []);

  const login = useCallback(
    async ({ email, password }) => {
      const data = await loginRequest({ email, password });
      return applySession(data);
    },
    [applySession]
  );

  const register = useCallback(
    async ({ name, email, password }) => {
      const data = await registerRequest({ name, email, password });
      return applySession(data);
    },
    [applySession]
  );

  const clearSession = useCallback(() => {
    clearStoredSession();
    setSession({ token: null, user: null });
    setValidated(true);
  }, []);

  const logout = useCallback(async () => {
    const token = session.token;
    clearSession();
    if (!token) return;
    try {
      await logoutRequest({ token });
    } catch {
      // JWTs are stateless; local sign-out already succeeded even if the
      // best-effort logout request cannot reach the server.
    }
  }, [clearSession, session.token]);

  const handleSessionRejection = useCallback(
    (error) => {
      if (error?.status === 401) {
        clearSession();
        return true;
      }
      return false;
    },
    [clearSession]
  );

  const updateProfile = useCallback(
    async ({ name }) => {
      try {
        const user = await updateProfileRequest({ token: session.token, name });
        const next = { token: session.token, user };
        saveStoredSession(next);
        setSession(next);
        return user;
      } catch (error) {
        handleSessionRejection(error);
        throw error;
      }
    },
    [handleSessionRejection, session.token]
  );

  const changePassword = useCallback(
    async ({ currentPassword, newPassword }) => {
      try {
        const user = await changePasswordRequest({ token: session.token, currentPassword, newPassword });
        const next = { token: session.token, user };
        saveStoredSession(next);
        setSession(next);
        return user;
      } catch (error) {
        handleSessionRejection(error);
        throw error;
      }
    },
    [handleSessionRejection, session.token]
  );

  const deleteAccount = useCallback(
    async ({ password }) => {
      try {
        const result = await deleteAccountRequest({ token: session.token, password });
        clearSession();
        return result;
      } catch (error) {
        handleSessionRejection(error);
        throw error;
      }
    },
    [clearSession, handleSessionRejection, session.token]
  );

  const value = useMemo(
    () => ({
      user: session.user,
      token: session.token,
      isAuthenticated: Boolean(session.token && session.user),
      initializing: !validated,
      login,
      register,
      logout,
      clearSession,
      updateProfile,
      changePassword,
      deleteAccount
    }),
    [session, validated, login, register, logout, clearSession, updateProfile, changePassword, deleteAccount]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
