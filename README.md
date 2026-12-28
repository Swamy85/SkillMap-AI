# SkillMap-AI

SkillMap-AI is a full-stack career analysis application that extracts skills from resumes, compares them with job descriptions, visualizes skill coverage, and generates personalized learning roadmaps.

## Features

- Resume parsing for PDF, DOC, and DOCX files
- Resume-only and resume-plus-job-description analysis modes
- AI-powered skill extraction and proficiency estimates
- Skill-gap comparison against job requirements
- Radar, category, summary, and evidence views
- Personalized learning roadmap with trackable progress
- JWT authentication, profile management, and saved analysis history
- MongoDB persistence with a test in-memory store
- OpenRouter, Ollama, and OpenAI-compatible AI provider support

## Tech Stack

| Area | Technologies |
| --- | --- |
| Frontend | React 19, Vite 8, React Router, Axios |
| Backend | Node.js, Express 5, Mongoose, Zod, JWT, bcrypt |
| Database | MongoDB |
| AI | OpenRouter, Ollama, or an OpenAI-compatible API |
| Testing | Node.js test runner |
| Deployment | Render and Vercel |

## Project Structure

```text
SkillMap-AI/
├── client/                 # React and Vite web application
│   ├── src/pages/          # Application routes and screens
│   ├── src/components/     # Reusable UI components
│   └── src/services/       # API clients
├── server/                 # Express API
│   └── src/
│       ├── controllers/
│       ├── routes/
│       ├── services/
│       ├── repositories/
│       └── models/
├── render.yaml             # Render Blueprint for the API
└── README.md
```

## Prerequisites

- Node.js 20 or newer
- MongoDB
- An AI provider:
  - OpenRouter API key, or
  - A local or hosted Ollama instance, or
  - An OpenAI-compatible API endpoint

## Local Setup

### 1. Configure the API

```bash
cd server
cp .env.example .env
npm ci
```

Set at least `MONGODB_URI`, `JWT_SECRET`, and the variables for your selected AI provider. The example configuration uses OpenRouter.

Start the API:

```bash
npm run dev
```

The API runs at `http://localhost:5000`. Its health endpoint is `http://localhost:5000/api/v1/health`.

### 2. Configure the web client

In another terminal:

```bash
cd client
cp .env.example .env
npm ci
npm run dev
```

The client runs at `http://localhost:5173` and uses `http://localhost:5000/api/v1` by default.

## Environment Variables

### Server

| Variable | Purpose |
| --- | --- |
| `PORT` | API port; defaults to `5000` |
| `NODE_ENV` | Runtime environment |
| `CLIENT_URL` | Allowed CORS origin |
| `MONGODB_URI` | MongoDB connection string |
| `JWT_SECRET` | Secret used to sign authentication tokens |
| `JWT_EXPIRES_IN` | Token lifetime; defaults to `7d` |
| `AI_PROVIDER` | `openrouter`, `ollama`, or `openai-compatible` |
| `OPENROUTER_API_KEY` | OpenRouter API key |
| `OPENROUTER_MODEL` | OpenRouter model ID |
| `OLLAMA_BASE_URL` | Ollama server URL |
| `OLLAMA_MODEL` | Ollama model name |
| `OPENAI_API_KEY` | OpenAI-compatible API key |
| `OPENAI_MODEL` | OpenAI-compatible model name |
| `OPENAI_BASE_URL` | OpenAI-compatible API base URL |

See [`server/.env.example`](server/.env.example) for all provider and timeout settings.

### Client

| Variable | Purpose |
| --- | --- |
| `VITE_API_BASE_URL` | API base URL, including `/api/v1` |

See [`client/.env.example`](client/.env.example).

Never put API keys or JWT secrets in `VITE_*` variables.

## API Overview

| Method | Endpoint | Access |
| --- | --- | --- |
| `GET` | `/api/v1/health` | Public |
| `POST` | `/api/v1/auth/register` | Public |
| `POST` | `/api/v1/auth/login` | Public |
| `GET` | `/api/v1/auth/me` | Authenticated |
| `PATCH` | `/api/v1/auth/me` | Authenticated |
| `DELETE` | `/api/v1/auth/me` | Authenticated |
| `POST` | `/api/v1/analysis/process` | Optional authentication |
| `POST` | `/api/v1/analysis/roadmap` | Optional authentication |
| `GET` | `/api/v1/analysis/history` | Authenticated |
| `GET` | `/api/v1/analysis/history/:id` | Authenticated |
| `PATCH` | `/api/v1/analysis/history/:id/roadmap/progress` | Authenticated |
| `DELETE` | `/api/v1/analysis/history/:id` | Authenticated |

Protected requests use `Authorization: Bearer <token>`.

The server also validates uploaded resume files by extension, declared MIME type, and file signature. The maximum upload size is 5 MB.

## Testing

Run the API test suite:

```bash
cd server
npm test
```

Run the frontend lint and production build:

```bash
cd client
npm run lint
npm run build
```

## Deployment

### Render

The root [`render.yaml`](render.yaml) defines the `skillmap-ai-api` web service.

Create the service from the Render Blueprint, then configure:

- `MONGODB_URI`
- `OPENROUTER_API_KEY`
- `CLIENT_URL`

Render generates `JWT_SECRET`. The API health check is:

```text
https://<render-service>.onrender.com/api/v1/health
```

### Vercel

Import the repository and set the Vercel project root to `client`.

- Build command: `npm run build`
- Output directory: `dist`
- Environment variable: `VITE_API_BASE_URL=https://<render-service>.onrender.com/api/v1`

Set `CLIENT_URL` on Render to the exact deployed Vercel origin so CORS allows browser requests.

## Security and Configuration

- Keep `.env` files out of source control.
- Use a strong, unique `JWT_SECRET`.
- Configure MongoDB network access only for the required deployment origin or network.
- Use HTTPS for deployed client and API endpoints.
- Do not commit AI provider keys or database credentials.
