import multer from "multer";
import { ApiError } from "../utils/ApiError.js";

export function toApiError(error) {
  if (error instanceof ApiError) return error;

  if (error instanceof multer.MulterError) {
    switch (error.code) {
      case "LIMIT_FILE_SIZE":
        return new ApiError(413, "RESUME_TOO_LARGE", "This file is larger than 5 MB. Choose a smaller file.");
      case "LIMIT_UNEXPECTED_FILE":
        return new ApiError(400, "INVALID_UPLOAD", 'Upload a single resume file using the "resume" field.');
      case "LIMIT_FILE_COUNT":
        return new ApiError(400, "INVALID_UPLOAD", "Upload only one resume file.");
      case "LIMIT_FIELD_VALUE":
        return new ApiError(
          400,
          "JOB_DESCRIPTION_TOO_LONG",
          "One of the submitted text fields is too long. Shorten the job description and try again."
        );
      default:
        return new ApiError(400, "INVALID_UPLOAD", "The upload could not be processed. Upload a single PDF, DOC, or DOCX resume file.");
    }
  }

  if (error?.type === "entity.too.large") {
    return new ApiError(413, "PAYLOAD_TOO_LARGE", "The request payload is too large.");
  }

  if (error instanceof SyntaxError && error?.status === 400) {
    return new ApiError(400, "INVALID_JSON", "The request body contains invalid JSON.");
  }

  const status = Number.isInteger(error?.status) && error.status >= 400 && error.status < 600 ? error.status : 500;
  const message =
    process.env.NODE_ENV === "production" ? "Internal server error." : error?.message || "Internal server error.";

  return new ApiError(status, "INTERNAL_ERROR", message, { retryable: status >= 500 });
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  const apiError = toApiError(error);

  if (apiError.status >= 500) {
    // Log only metadata and stack traces for unexpected errors. Request bodies
    // and resume/job-description contents are never logged.
    if (error instanceof ApiError) {
      console.error(`[api] ${req.method} ${req.originalUrl} -> ${apiError.status} ${apiError.code}`);
    } else {
      console.error(`[api] ${req.method} ${req.originalUrl} -> ${apiError.status} ${apiError.code}`);
      console.error(error?.stack || error);
    }
  }

  res.status(apiError.status).json({
    success: false,
    message: apiError.message,
    error: {
      code: apiError.code,
      retryable: apiError.retryable
    }
  });
}
