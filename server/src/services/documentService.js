import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";
import WordExtractor from "word-extractor";
import { MIN_EXTRACTED_TEXT_LENGTH } from "../config/analysisConfig.js";
import { ApiError } from "../utils/ApiError.js";
import { withTempFile } from "../utils/tempFile.js";

function normalizeText(rawText) {
  return String(rawText ?? "")
    .replace(/\u0000/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function extractPdfText(buffer) {
  // Copy into a dedicated Uint8Array because pdf.js may transfer ownership of
  // the underlying buffer to its worker.
  const parser = new PDFParse({ data: new Uint8Array(buffer), verbosity: 0 });
  try {
    const result = await parser.getText();
    return result?.text ?? "";
  } finally {
    await parser.destroy().catch(() => {});
  }
}

async function extractDocxText(buffer) {
  const result = await mammoth.extractRawText({ buffer });
  return result?.value ?? "";
}

async function extractDocText(buffer) {
  return withTempFile(buffer, "doc", async (filePath) => {
    const extractor = new WordExtractor();
    const document = await extractor.extract(filePath);
    return [
      document.getBody(),
      document.getFootnotes(),
      document.getEndnotes()
    ]
      .filter(Boolean)
      .join("\n");
  });
}

const EXTRACTORS = {
  pdf: extractPdfText,
  docx: extractDocxText,
  doc: extractDocText
};

export async function extractResumeText({ buffer, extension }) {
  const extractor = EXTRACTORS[extension];

  if (!extractor) {
    throw new ApiError(415, "UNSUPPORTED_FILE_TYPE", "Unsupported file type. Upload a PDF, DOC, or DOCX file.");
  }

  let rawText;

  try {
    rawText = await extractor(buffer);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    // Log only the error type and format; never log resume content.
    console.warn(`Resume text extraction failed for a .${extension} file (${error?.name || "Error"}).`);
    throw new ApiError(
      422,
      "RESUME_PARSE_FAILED",
      "The resume could not be read. The file may be corrupted, password-protected, or in an unsupported variant.",
      { retryable: false }
    );
  }

  const text = normalizeText(rawText);

  if (text.length < MIN_EXTRACTED_TEXT_LENGTH) {
    throw new ApiError(
      422,
      "RESUME_NO_READABLE_TEXT",
      "No readable text could be extracted from this resume. It may be empty, image-only, or scanned.",
      { retryable: false }
    );
  }

  return { text, characterCount: text.length };
}
