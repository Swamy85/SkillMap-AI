import { Router } from "express";
import {
  changePasswordRequest,
  deleteAccountRequest,
  loginRequest,
  logoutRequest,
  meRequest,
  registerRequest,
  updateProfileRequest
} from "../controllers/authController.js";
import { requireAuth } from "../middleware/authMiddleware.js";

const router = Router();

router.post("/register", registerRequest);
router.post("/login", loginRequest);
router.get("/me", requireAuth, meRequest);
router.patch("/me", requireAuth, updateProfileRequest);
router.delete("/me", requireAuth, deleteAccountRequest);
router.post("/change-password", requireAuth, changePasswordRequest);
router.post("/logout", logoutRequest);

export default router;
