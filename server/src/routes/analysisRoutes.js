import { Router } from "express";
import { processAnalysisRequest } from "../controllers/analysisController.js";
import {
  deleteHistoryItemRequest,
  getHistoryItemRequest,
  listHistoryRequest,
  updateRoadmapProgressRequest
} from "../controllers/analysisHistoryController.js";
import { generateRoadmapRequest } from "../controllers/roadmapController.js";
import { optionalAuth, requireAuth } from "../middleware/authMiddleware.js";
import { uploadResume } from "../middleware/uploadResume.js";

const router = Router();

router.post("/process", optionalAuth, uploadResume, processAnalysisRequest);
router.post("/roadmap", optionalAuth, generateRoadmapRequest);
router.get("/history", requireAuth, listHistoryRequest);
router.get("/history/:id", requireAuth, getHistoryItemRequest);
router.patch("/history/:id/roadmap/progress", requireAuth, updateRoadmapProgressRequest);
router.delete("/history/:id", requireAuth, deleteHistoryItemRequest);

export default router;
