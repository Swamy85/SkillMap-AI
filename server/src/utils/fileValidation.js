import path from "node:path";
import { ApiError } from "./ApiError.js";
import { ALLOWED_RESUME_EXTENSIONS, MAX_RESUME_SIZE_BYTES } from "../config/analysisConfig.js";

// Declared MIME types are only a secondary signal. The file signature is the
// authoritative check because browsers and clients report MIME types
// inconsistently (and clients can lie).
const MIME_TYPES_BY_EXTENSION = {
  pdf: new Set(["application/pdf", "application/x-pdf", "application/octet-stream", ""]),
  doc: new Set(["application/msword", "application/vnd.ms-word", "application/octet-stream", ""]),
  docx: new Set([
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/zip",
    "application/x-zip-compressed",
    "application/octet-stream",
    ""
  ])
};

const PDF_SIGNATURE = Buffer.from("%PDF-", "ascii");
const ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const OLE_SIGNATURE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

export function sanitizeFileName(rawName) {
  const withoutPath = String(rawName ?? "").replace(/\\/g, "/").split("/").pop() ?? "";
  const cleaned = withoutPath.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return cleaned.slice(0, 180) || "resume";
}

export function getExtension(fileName) {
  const base = sanitizeFileName(fileName);
  return path.extname(base).slice(1).toLowerCase();
}

function hasExpectedSignature(buffer, extension) {
  if (extension === "pdf") {
    // The PDF header may be preceded by a small amount of data per the spec.
    return buffer.subarray(0, 1024).includes(PDF_SIGNATURE);
  }
  if (extension === "docx") {
    return buffer.length >= 4 && buffer.subarray(0, 4).equals(ZIP_SIGNATURE);
  }
  if (extension === "doc") {
    return buffer.length >= 8 && buffer.subarray(0, 8).equals(OLE_SIGNATURE);
  }
  return false;
}

export function validateResumeFile(file) {
  if (!file || !Buffer.isBuffer(file.buffer)) {
    throw new ApiError(400, "RESUME_REQUIRED", "Upload a resume file to analyze.");
  }

  const fileName = sanitizeFileName(file.originalname);
  const extension = getExtension(fileName);

  if (!ALLOWED_RESUME_EXTENSIONS.includes(extension)) {
    throw new ApiError(415, "UNSUPPORTED_FILE_TYPE", "Unsupported file type. Upload a PDF, DOC, or DOCX file.");
  }

  const buffer = file.buffer;

  if (buffer.length === 0) {
    throw new ApiError(400, "RESUME_EMPTY", "The uploaded resume file is empty.");
  }

  if (buffer.length > MAX_RESUME_SIZE_BYTES) {
    throw new ApiError(413, "RESUME_TOO_LARGE", "This file is larger than 5 MB. Choose a smaller file.");
  }

  const declaredMime = String(file.mimetype || "").split(";")[0].trim().toLowerCase();
  const allowedMimes = MIME_TYPES_BY_EXTENSION[extension];

  if (declaredMime && !allowedMimes.has(declaredMime)) {
    throw new ApiError(
      415,
      "UNSUPPORTED_FILE_TYPE",
      "The file's declared type does not match its extension. Upload a valid PDF, DOC, or DOCX file."
    );
  }

  if (!hasExpectedSignature(buffer, extension)) {
    throw new ApiError(
      415,
      "RESUME_CONTENT_MISMATCH",
      `The file content does not match a valid .${extension} document. Upload a valid PDF, DOC, or DOCX file.`
    );
  }

  return {
    fileName,
    extension,
    mimeType: declaredMime || "application/octet-stream",
    size: buffer.length
  };
}
