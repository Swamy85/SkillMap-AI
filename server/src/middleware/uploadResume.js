import path from "node:path";
import multer from "multer";
import { ALLOWED_RESUME_EXTENSIONS, MAX_RESUME_SIZE_BYTES } from "../config/analysisConfig.js";
import { ApiError } from "../utils/ApiError.js";

// Memory storage keeps uploads off disk entirely. Temporary files are only
// created inside documentService for the legacy .doc parser and are removed
// immediately afterwards.
const storage = multer.memoryStorage();

function fileFilter(req, file, callback) {
  const extension = path.extname(file.originalname || "").slice(1).toLowerCase();
  if (!ALLOWED_RESUME_EXTENSIONS.includes(extension)) {
    callback(new ApiError(415, "UNSUPPORTED_FILE_TYPE", "Unsupported file type. Upload a PDF, DOC, or DOCX file."));
    return;
  }
  callback(null, true);
}

export const uploadResume = multer({
  storage,
  limits: {
    fileSize: MAX_RESUME_SIZE_BYTES,
    files: 1,
    fields: 6,
    fieldSize: 64 * 1024,
    parts: 10
  },
  fileFilter
}).single("resume");
