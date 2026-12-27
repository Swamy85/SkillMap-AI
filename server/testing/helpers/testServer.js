import { once } from "node:events";

export async function startTestServer() {
  process.env.NODE_ENV = "test";
  const { default: app } = await import("../../src/app.js");
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();

  return {
    origin: `http://127.0.0.1:${port}`,
    baseUrl: `http://127.0.0.1:${port}/api/v1`,
    async close() {
      server.closeAllConnections?.();
      await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    }
  };
}

export async function postAnalysis(baseUrl, options = {}) {
  const {
    file,
    fileName = "resume.pdf",
    fileType = "application/pdf",
    fieldName = "resume",
    mode = "resume",
    jobDescription = "",
    accept = "application/json",
    token = null,
    fields = {}
  } = options;

  const form = new FormData();

  if (mode !== undefined) form.append("mode", mode);
  if (jobDescription !== undefined) form.append("jobDescription", jobDescription);

  for (const [key, value] of Object.entries(fields)) {
    form.append(key, value);
  }

  if (file !== undefined) {
    form.append(fieldName, new Blob([file], { type: fileType }), fileName);
  }

  const headers = {};
  if (accept) headers.Accept = accept;
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${baseUrl}/analysis/process`, {
    method: "POST",
    headers,
    body: form
  });

  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }

  return {
    response,
    status: response.status,
    contentType: response.headers.get("content-type") || "",
    text,
    json
  };
}

export async function postRoadmap(baseUrl, body, options = {}) {
  const response = await fetch(`${baseUrl}/analysis/roadmap`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    body: typeof body === "string" ? body : JSON.stringify(body)
  });

  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }

  return {
    response,
    status: response.status,
    contentType: response.headers.get("content-type") || "",
    text,
    json
  };
}

export async function requestJson(baseUrl, path, options = {}) {
  const { method = "GET", body, token = null, headers = {} } = options;
  const finalHeaders = { Accept: "application/json", ...headers };

  if (token) finalHeaders.Authorization = `Bearer ${token}`;

  let requestBody;
  if (body !== undefined) {
    if (typeof body === "string") {
      requestBody = body;
    } else {
      requestBody = JSON.stringify(body);
    }
    if (!finalHeaders["Content-Type"]) finalHeaders["Content-Type"] = "application/json";
  }

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: finalHeaders,
    body: requestBody
  });

  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }

  return {
    response,
    status: response.status,
    contentType: response.headers.get("content-type") || "",
    text,
    json
  };
}

export function parseNdjson(text) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}
