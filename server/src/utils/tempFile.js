import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

/**
 * Writes a buffer to a unique temporary directory for parsers that need a file
 * path, then always removes the directory and file in a finally block.
 * Uploaded content is never written to permanent storage.
 */
export async function withTempFile(buffer, extension, handler) {
  const safeExtension = String(extension).replace(/[^a-z0-9]/gi, "").toLowerCase() || "tmp";
  const directory = await mkdtemp(path.join(os.tmpdir(), "skillmap-ai-"));
  const filePath = path.join(directory, `upload-${randomUUID()}.${safeExtension}`);

  try {
    await writeFile(filePath, buffer, { mode: 0o600, flag: "wx" });
    return await handler(filePath);
  } finally {
    await rm(directory, { recursive: true, force: true }).catch(() => {
      // Cleanup failures must not mask the parsing result; the OS temp directory
      // is cleared on reboot and contains only the ephemeral upload.
    });
  }
}
