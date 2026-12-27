import test from "node:test";
import assert from "node:assert/strict";
import { access, readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createDocxBuffer, createPdfBuffer, readFixtureBuffer, SAMPLE_RESUME_LINES } from "./helpers/fixtures.js";
import { extractResumeText } from "../src/services/documentService.js";
import { withTempFile } from "../src/utils/tempFile.js";
import { validateResumeFile } from "../src/utils/fileValidation.js";

test("extracts readable text from a valid PDF", async () => {
  const buffer = createPdfBuffer(SAMPLE_RESUME_LINES);
  const result = await extractResumeText({ buffer, extension: "pdf" });

  assert.match(result.text, /Jane Doe - Software Engineer/);
  assert.match(result.text, /React, Node\.js/);
  assert.ok(result.characterCount > 100);
});

test("extracts readable text from a valid DOCX", async () => {
  const buffer = await createDocxBuffer(SAMPLE_RESUME_LINES);
  const result = await extractResumeText({ buffer, extension: "docx" });

  assert.match(result.text, /Jane Doe - Software Engineer/);
  assert.match(result.text, /Skills: JavaScript/);
});

test("extracts readable text from a legacy OLE .doc fixture", async () => {
  const buffer = await readFixtureBuffer("sample-resume.doc");
  const result = await extractResumeText({ buffer, extension: "doc" });

  assert.match(result.text, /second test of reviewing/);
});

test("extracts readable text from the DOCX fixture as well", async () => {
  const buffer = await readFixtureBuffer("sample-resume.docx");
  const result = await extractResumeText({ buffer, extension: "docx" });

  assert.match(result.text, /second test of reviewing/);
});

test("rejects a corrupted PDF with a clear parse error", async () => {
  const buffer = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.from("this is not a valid pdf body")]);

  await assert.rejects(extractResumeText({ buffer, extension: "pdf" }), (error) => {
    assert.equal(error.status, 422);
    assert.equal(error.code, "RESUME_PARSE_FAILED");
    assert.equal(error.retryable, false);
    return true;
  });
});

test("rejects a corrupted DOCX with a clear parse error", async () => {
  const buffer = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("corrupted zip content")]);

  await assert.rejects(extractResumeText({ buffer, extension: "docx" }), (error) => {
    assert.equal(error.status, 422);
    assert.equal(error.code, "RESUME_PARSE_FAILED");
    return true;
  });
});

test("rejects a corrupted DOC with a clear parse error", async () => {
  const buffer = Buffer.concat([
    Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
    Buffer.alloc(128, 0)
  ]);

  await assert.rejects(extractResumeText({ buffer, extension: "doc" }), (error) => {
    assert.equal(error.status, 422);
    assert.equal(error.code, "RESUME_PARSE_FAILED");
    return true;
  });
});

test("rejects a PDF with no readable text", async () => {
  const buffer = createPdfBuffer([]);

  await assert.rejects(extractResumeText({ buffer, extension: "pdf" }), (error) => {
    assert.equal(error.status, 422);
    assert.equal(error.code, "RESUME_NO_READABLE_TEXT");
    return true;
  });
});

test("rejects unsupported extensions", async () => {
  await assert.rejects(extractResumeText({ buffer: Buffer.from("plain text"), extension: "txt" }), (error) => {
    assert.equal(error.status, 415);
    assert.equal(error.code, "UNSUPPORTED_FILE_TYPE");
    return true;
  });
});

test("temporary files are removed after success and after failure", async () => {
  let successPath = "";

  const result = await withTempFile(Buffer.from("temporary content"), "doc", async (filePath) => {
    successPath = filePath;
    await access(filePath);
    return "ok";
  });

  assert.equal(result, "ok");
  await assert.rejects(access(successPath), { code: "ENOENT" });
  await assert.rejects(access(path.dirname(successPath)), { code: "ENOENT" });

  let failurePath = "";
  await assert.rejects(
    withTempFile(Buffer.from("temporary content"), "doc", async (filePath) => {
      failurePath = filePath;
      await access(filePath);
      throw new Error("simulated parser failure");
    }),
    /simulated parser failure/
  );

  await assert.rejects(access(failurePath), { code: "ENOENT" });
  await assert.rejects(access(path.dirname(failurePath)), { code: "ENOENT" });
});

test("no skillmap temp directories remain after document extraction", async () => {
  const docBuffer = await readFixtureBuffer("sample-resume.doc");
  const corruptBuffer = Buffer.concat([
    Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
    Buffer.alloc(64, 0)
  ]);

  await extractResumeText({ buffer: docBuffer, extension: "doc" });
  await assert.rejects(extractResumeText({ buffer: corruptBuffer, extension: "doc" }));

  const leftovers = (await readdir(os.tmpdir())).filter((name) => name.startsWith("skillmap-ai-"));
  assert.deepEqual(leftovers, []);
});

test("file validation rejects mismatched content, MIME types, empty and oversized files", () => {
  const pdf = createPdfBuffer(SAMPLE_RESUME_LINES);

  assert.throws(
    () => validateResumeFile({ originalname: "resume.pdf", mimetype: "image/png", buffer: pdf }),
    (error) => error.code === "UNSUPPORTED_FILE_TYPE" && error.status === 415
  );

  assert.throws(
    () => validateResumeFile({ originalname: "resume.pdf", mimetype: "application/pdf", buffer: Buffer.from("not a pdf at all") }),
    (error) => error.code === "RESUME_CONTENT_MISMATCH" && error.status === 415
  );

  assert.throws(
    () => validateResumeFile({ originalname: "resume.pdf", mimetype: "application/pdf", buffer: Buffer.alloc(0) }),
    (error) => error.code === "RESUME_EMPTY" && error.status === 400
  );

  assert.throws(
    () =>
      validateResumeFile({
        originalname: "resume.pdf",
        mimetype: "application/pdf",
        buffer: Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(5 * 1024 * 1024)])
      }),
    (error) => error.code === "RESUME_TOO_LARGE" && error.status === 413
  );

  assert.throws(
    () => validateResumeFile({ originalname: "resume.exe", mimetype: "application/octet-stream", buffer: pdf }),
    (error) => error.code === "UNSUPPORTED_FILE_TYPE" && error.status === 415
  );

  const valid = validateResumeFile({ originalname: "C:\\temp\\..\\jane-resume.pdf", mimetype: "application/pdf", buffer: pdf });
  assert.equal(valid.fileName, "jane-resume.pdf");
  assert.equal(valid.extension, "pdf");
});
