import {
  changeUserPassword,
  deleteUserAccount,
  loginUser,
  registerUser,
  updateUserProfile
} from "../services/authService.js";

/**
 * POST /api/v1/auth/register
 */
export async function registerRequest(req, res, next) {
  try {
    const data = await registerUser(req.body);

    res.status(201).json({
      success: true,
      message: "Account created.",
      data
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/login
 */
export async function loginRequest(req, res, next) {
  try {
    const data = await loginUser(req.body);

    res.status(200).json({
      success: true,
      message: "Signed in.",
      data
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/auth/me
 */
export function meRequest(req, res) {
  res.status(200).json({
    success: true,
    message: "Authenticated.",
    data: { user: req.user }
  });
}

/**
 * PATCH /api/v1/auth/me
 *
 * Updates the signed-in user's display name.
 */
export async function updateProfileRequest(req, res, next) {
  try {
    const data = await updateUserProfile({ userId: req.user.id, body: req.body });

    res.status(200).json({
      success: true,
      message: "Profile updated.",
      data
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/change-password
 */
export async function changePasswordRequest(req, res, next) {
  try {
    const data = await changeUserPassword({ userId: req.user.id, body: req.body });

    res.status(200).json({
      success: true,
      message: "Password changed.",
      data
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/v1/auth/me
 *
 * Deletes the signed-in user's saved analyses, then the account itself.
 */
export async function deleteAccountRequest(req, res, next) {
  try {
    const data = await deleteUserAccount({ userId: req.user.id, body: req.body });

    res.status(200).json({
      success: true,
      message: "Account deleted.",
      data
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/logout
 *
 * JWTs are stateless, so logout is completed by the client discarding its
 * token. This endpoint intentionally succeeds even with an expired/missing
 * token so clients can always finish signing out.
 */
export function logoutRequest(req, res) {
  res.status(200).json({
    success: true,
    message: "Signed out."
  });
}
