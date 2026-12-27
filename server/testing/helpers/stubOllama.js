import http from "node:http";

/**
 * Starts a local HTTP server that imitates the Ollama API surface used by the
 * provider adapter. Tests use it to exercise the real HTTP provider code path
 * deterministically. It is never used by application code.
 */
export async function startStubOllama(handler) {
  let requestCount = 0;
  const requests = [];
  const sockets = new Set();

  const server = http.createServer((req, res) => {
    let rawBody = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      rawBody += chunk;
    });
    req.on("end", async () => {
      requestCount += 1;
      let body = null;
      try {
        body = JSON.parse(rawBody || "{}");
      } catch {
        body = null;
      }

      const record = { url: req.url, method: req.method, headers: req.headers, body, rawBody };
      requests.push(record);

      try {
        await handler({ req, res, body, requestNumber: requestCount, record });
      } catch (error) {
        if (!res.headersSent) res.writeHead(500, { "Content-Type": "application/json" });
        if (!res.writableEnded) res.end(JSON.stringify({ error: String(error?.message || error) }));
      }
    });
  });

  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    requests,
    get requestCount() {
      return requestCount;
    },
    reset() {
      requestCount = 0;
      requests.length = 0;
    },
    async close() {
      for (const socket of sockets) socket.destroy();
      await new Promise((resolve) => server.close(resolve));
    }
  };
}

export function sendOllamaContent(res, content, status = 200, { doneReason = null } = {}) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(
    JSON.stringify({
      model: "stub-model",
      message: { role: "assistant", content },
      done: true,
      ...(doneReason ? { done_reason: doneReason } : {})
    })
  );
}
