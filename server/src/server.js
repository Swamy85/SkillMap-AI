import "dotenv/config";

import app from "./app.js";
import { DEFAULT_REQUEST_TIMEOUT_MS } from "./config/analysisConfig.js";
import { connectDatabase } from "./config/database.js";

const PORT = process.env.PORT || 5000;

const resolveRequestTimeoutMs = () => {
  const configured = Number(process.env.REQUEST_TIMEOUT_MS);
  return Number.isFinite(configured) && configured >= 1000 ? configured : DEFAULT_REQUEST_TIMEOUT_MS;
};

const startServer = async () => {
  try {
    await connectDatabase();

    const server = app.listen(PORT, () => {
      console.log(`SkillMap-AI server running on port ${PORT}`);
      console.log(`Health: http://localhost:${PORT}/api/v1/health`);
      console.log(`Analysis: POST http://localhost:${PORT}/api/v1/analysis/process`);
      console.log(`Auth: POST http://localhost:${PORT}/api/v1/auth/register | /login`);
      console.log(`History: GET http://localhost:${PORT}/api/v1/analysis/history`);
    });

    const requestTimeoutMs = resolveRequestTimeoutMs();
    server.requestTimeout = requestTimeoutMs;
    server.headersTimeout = Math.min(65000, requestTimeoutMs);
    server.keepAliveTimeout = Math.min(65000, requestTimeoutMs);
  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exit(1);
  }
};

startServer();
