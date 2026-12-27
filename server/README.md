# SkillMap-AI Server

Express API for SkillMap-AI. It includes the real resume analysis pipeline
(document upload and text extraction, optional job-description analysis, AI
skill extraction through a server-side provider adapter, structured validation,
and formatted results for the dashboard), personalized learning roadmap
generation from a completed analysis, JWT/bcrypt authentication, saved analysis
history with persisted roadmaps and per-step progress tracking for signed-in
users, and profile/account management (display name, password change, account
deletion with cascading saved analyses).

## Requirements

- Node.js 20+ (developed and tested on Node 22)
- MongoDB connection for `npm start` / `npm run dev` (the startup path connects
  to MongoDB before listening; users and saved analyses are stored there)
- An AI provider: OpenRouter (selected in `.env.example`), local Ollama, or an
  OpenAI-compatible API
- `JWT_SECRET` configured for authentication

## Setup

```bash
cd server
npm install
copy .env.example .env   # then fill in MONGODB_URI, JWT_SECRET, and OPENROUTER_API_KEY
npm run dev              # nodemon on http://localhost:5000
```

## Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `5000` | HTTP port |
| `NODE_ENV` | `development` | Runtime environment |
| `CLIENT_URL` | `http://localhost:5173` | Allowed CORS origin |
| `MONGODB_URI` | — | MongoDB connection used at startup; stores users and saved analyses |
| `JWT_SECRET` | — | Required HS256 signing secret; missing/blank fails auth with `500 AUTH_NOT_CONFIGURED` |
| `JWT_EXPIRES_IN` | `7d` | Token lifetime: integer seconds or `<n>s\|m\|h\|d\|w`; unparseable values fall back to 7 days |
| `ANALYSIS_STORE` | — | Test seam only: set to `memory` to use the in-memory repositories (also automatic when `NODE_ENV=test`) |
| `AI_PROVIDER` | `ollama` | `ollama`, `openrouter`, or `openai-compatible` (`.env.example` selects `openrouter`) |
| `OPENROUTER_API_KEY` | — | Required when `AI_PROVIDER=openrouter` (create a free key at openrouter.ai/keys) |
| `OPENROUTER_MODEL` | `openrouter/free` | OpenRouter model ID; `openrouter/free` routes only to free models, or pin a `:free` model ID |
| `OPENROUTER_BASE_URL` | `https://openrouter.ai/api/v1` | OpenRouter API base URL |
| `OPENROUTER_REASONING` | `off` | Disables reasoning tokens on free reasoning models so extraction finishes quickly; other values: `auto` (provider default), `minimal`/`low`/`medium`/`high` (effort), or an integer (reasoning max_tokens) |
| `OPENROUTER_SITE_URL` | — | Optional `HTTP-Referer` attribution header sent to OpenRouter |
| `OLLAMA_BASE_URL` | — | Ollama base URL, e.g. `http://127.0.0.1:11434` |
| `OLLAMA_MODEL` | — | Ollama model; `qwen2.5:3b` gives richer extraction but is slow on CPU (see Known limitations) |
| `OLLAMA_API_KEY` | — | Optional bearer token for hosted/authenticated Ollama |
| `OLLAMA_NUM_CTX` | `6144` | Ollama context window |
| `OLLAMA_NUM_PREDICT` | `2048` | Ollama max generated tokens (headroom for job-mode JSON with fuller requirement lists) |
| `OLLAMA_KEEP_ALIVE` | `30m` | How long Ollama keeps the model loaded between analysis and roadmap calls |
| `OPENAI_API_KEY` | — | Required when `AI_PROVIDER=openai-compatible` |
| `OPENAI_MODEL` | — | Required when `AI_PROVIDER=openai-compatible` |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | OpenAI-compatible base URL |
| `AI_TIMEOUT_MS` | `120000` | Hard timeout per AI provider request (min `1000`) |
| `REQUEST_TIMEOUT_MS` | `180000` | HTTP server request timeout (min `1000`) |
| `EMBEDDING_MODEL` | — | Existing embedding setting, not used by this pipeline |

AI credentials are read only on the server. They are never returned by the API
or included in health checks; `/api/v1/health` only reports
`{ provider, model, configured }`.

## API

### Authentication

All auth endpoints return the standard `{ success, message, data }` envelope.
Passwords are hashed with bcrypt (10 rounds) and never returned. Tokens are
HS256 JWTs with issuer `skillmap-ai` and subject set to the user id.

#### `POST /api/v1/auth/register`

Request body:

```json
{ "name": "Ada Lovelace", "email": "ada@example.com", "password": "analytical-engine-1843" }
```

- `name`: 2–80 characters after trimming.
- `email`: valid email, trimmed and lowercased; unique case-insensitively.
- `password`: 8–72 characters and at most 72 UTF-8 bytes (no composition rules).

Response `201`:

```json
{
  "success": true,
  "message": "Account created.",
  "data": {
    "token": "<jwt>",
    "expiresIn": 604800,
    "user": {
      "id": "…",
      "name": "Ada Lovelace",
      "email": "ada@example.com",
      "createdAt": "2026-01-01T00:00:00.000Z"
    }
  }
}
```

#### `POST /api/v1/auth/login`

Request body: `{ "email": "ada@example.com", "password": "..." }`. Returns `200`
with the same `{ token, expiresIn, user }` payload. Unknown email and wrong
password both return `401 INVALID_CREDENTIALS` with the message
`"Incorrect email or password."`.

#### `GET /api/v1/auth/me`

Requires `Authorization: Bearer <token>`. Returns `200` with
`{ "user": { "id", "name", "email", "createdAt" } }`.

#### `PATCH /api/v1/auth/me`

Requires `Authorization: Bearer <token>`. Updates the display name only.
Request body: `{ "name": "Ada Byron" }` (2–80 characters after trimming).
Returns `200` with `{ "user": { "id", "name", "email", "createdAt" } }`.
Invalid input returns `400 INVALID_PROFILE_UPDATE`.

#### `POST /api/v1/auth/change-password`

Requires `Authorization: Bearer <token>`. Request body:
`{ "currentPassword": "...", "newPassword": "..." }`. The new password follows
the registration rules (8–72 characters, at most 72 UTF-8 bytes). Returns `200`
with `{ "user": { "id", "name", "email", "createdAt" } }`. Wrong current
password returns `400 INVALID_CURRENT_PASSWORD`; invalid body or new password
returns `400 INVALID_PASSWORD_CHANGE`. Tokens are stateless, so the current
session token stays valid until it expires; future logins must use the new
password.

#### `DELETE /api/v1/auth/me`

Requires `Authorization: Bearer <token>`. Request body:
`{ "password": "..." }`. Verifies the password, deletes all of the user's saved
analyses, then deletes the account, and returns `200` with
`{ "id": "<user id>" }`. Wrong password returns `400 INVALID_CURRENT_PASSWORD`;
missing/invalid body returns `400 INVALID_ACCOUNT_DELETION`. After deletion,
existing tokens for the account are rejected with `401 INVALID_TOKEN`.

#### `POST /api/v1/auth/logout`

Stateless and public: always returns
`200 { "success": true, "message": "Signed out." }`. The client discards its
token; no server-side denylist is kept.

Auth error codes:

| HTTP | Code | When |
| --- | --- | --- |
| 400 | `INVALID_REGISTRATION` | Missing/invalid name, email, or password on register |
| 409 | `EMAIL_ALREADY_REGISTERED` | Email already belongs to an account |
| 400 | `INVALID_LOGIN_REQUEST` | Missing/invalid email or password on login |
| 401 | `INVALID_CREDENTIALS` | Unknown email or wrong password |
| 400 | `INVALID_PROFILE_UPDATE` | Missing/invalid name on profile update |
| 400 | `INVALID_PASSWORD_CHANGE` | Missing/invalid current or new password on password change |
| 400 | `INVALID_ACCOUNT_DELETION` | Missing/invalid password on account deletion |
| 400 | `INVALID_CURRENT_PASSWORD` | Current/password confirmation does not match the stored password |
| 401 | `AUTH_REQUIRED` | Protected endpoint called without an `Authorization` header |
| 401 | `INVALID_TOKEN` | Malformed header, bad signature/issuer, or deleted user |
| 401 | `TOKEN_EXPIRED` | Expired JWT |
| 500 | `AUTH_NOT_CONFIGURED` | `JWT_SECRET` is missing or blank |

### `POST /api/v1/analysis/process`

`multipart/form-data` fields:

| Field | Required | Rules |
| --- | --- | --- |
| `resume` | Yes | One file, `.pdf`, `.doc`, or `.docx`, max 5 MB. Extension, declared MIME type, and file signature are all checked. |
| `mode` | Yes | `resume` or `job` (case-insensitive, trimmed) |
| `jobDescription` | In `job` mode | 30–10,000 characters after trimming. Optional in `resume` mode; when supplied, job requirements are extracted and the original text is preserved. |

Default response (`Accept: application/json`):

```json
{
  "success": true,
  "message": "Resume analysis completed.",
  "data": {
    "mode": "job",
    "resume": {
      "fileName": "jane-doe.pdf",
      "fileType": "pdf",
      "extractedSkills": [
        {
          "name": "React",
          "category": "framework",
          "evidence": "Built a task management web application using React and Node.js",
          "evidenceLocation": "Experience",
          "confidence": 0.9,
          "estimatedProficiency": {
            "level": "intermediate",
            "score": 68,
            "isInference": true
          }
        }
      ],
      "skillsByCategory": {
        "technicalSkills": [],
        "programmingLanguages": [],
        "frameworks": [],
        "databases": [],
        "cloudTechnologies": [],
        "developmentTools": [],
        "softSkills": []
      },
      "education": [],
      "experience": [],
      "projects": [],
      "certifications": []
    },
    "job": {
      "title": "Frontend Developer",
      "description": "Original job description text, unchanged apart from trimming and newline normalization.",
      "requiredSkills": [{ "name": "React", "category": "framework", "evidenceFromJob": "..." }],
      "preferredSkills": [],
      "experienceRequirements": [],
      "educationRequirements": [],
      "responsibilities": [],
      "qualifications": []
    },
    "analysisStatus": "completed",
    "meta": {
      "provider": "ollama",
      "model": "qwen2.5:0.5b",
      "generatedAt": "2026-01-01T00:00:00.000Z",
      "proficiencyEstimatesAreInferences": true
    }
  }
}
```

- In `resume` mode without a job description, `job` is always `null`.
- `preferredSkills` never duplicates a skill already listed in `requiredSkills`.
- Proficiency levels and scores are AI inferences based on resume evidence, not
  verified assessments.
- No synthetic fallback data is generated. If the AI response cannot be
  validated after one repair attempt, the request fails with
  `AI_INVALID_RESPONSE`.
- Authentication is optional. Send `Authorization: Bearer <token>` to save the
  completed analysis for that user. The response `data` then also includes
  `savedAnalysisId` and `savedAt` (in both the JSON envelope and the final
  NDJSON `result` event). Guest responses are unchanged and contain no saved
  fields.
- Saved records contain the analysis JSON, mode, and file metadata (name, size,
  MIME type, extension) — never the uploaded file bytes. If persistence fails,
  the failure is logged without analysis contents and the completed analysis is
  still returned without `savedAnalysisId`.
- A supplied invalid or expired bearer token is rejected with `401` before the
  upload is processed or the AI provider is called.

#### Progress streaming

Send `Accept: application/x-ndjson` to receive newline-delimited JSON events at
real stage boundaries:

```json
{"type":"progress","stage":"extracting_text"}
{"type":"progress","stage":"identifying_skills"}
{"type":"progress","stage":"preparing_analysis"}
{"type":"result","data":{ "...analysis envelope data..." }}
```

Failures after the stream has started are sent as:

```json
{"type":"error","error":{"code":"RESUME_PARSE_FAILED","message":"...","retryable":false}}
```

Validation errors that occur before processing starts (missing file, invalid
mode, bad job description, unsupported file type, oversized upload) are returned
as a normal JSON `4xx` response even when NDJSON is requested.

#### Error format

```json
{
  "success": false,
  "message": "Human-readable message.",
  "error": { "code": "ERROR_CODE", "retryable": false }
}
```

| HTTP | Code | When |
| --- | --- | --- |
| 400 | `RESUME_REQUIRED` | No resume file was uploaded |
| 400 | `RESUME_EMPTY` | Uploaded file has zero bytes |
| 400 | `INVALID_ANALYSIS_MODE` | Missing or unknown `mode` |
| 400 | `JOB_DESCRIPTION_REQUIRED` | `job` mode without a job description |
| 400 | `JOB_DESCRIPTION_TOO_SHORT` / `JOB_DESCRIPTION_TOO_LONG` | Job description outside 30–10,000 characters |
| 400 | `INVALID_UPLOAD` | Wrong field name, multiple files, or malformed multipart request |
| 401 | `AUTH_REQUIRED` / `INVALID_TOKEN` / `TOKEN_EXPIRED` | Invalid or expired bearer token supplied with the request |
| 413 | `RESUME_TOO_LARGE` | File exceeds 5 MB |
| 415 | `UNSUPPORTED_FILE_TYPE` | Extension not allowed or declared MIME type mismatch |
| 415 | `RESUME_CONTENT_MISMATCH` | File signature does not match its extension |
| 422 | `RESUME_PARSE_FAILED` | Corrupted, password-protected, or unreadable document |
| 422 | `RESUME_NO_READABLE_TEXT` | Valid document with no extractable text (e.g. scanned/image-only PDF) |
| 502 | `AI_INVALID_RESPONSE` | Model output was not valid JSON or failed schema validation after one repair retry |
| 502 | `AI_PROVIDER_ERROR` | Provider returned an unexpected HTTP error |
| 502 | `AI_PROVIDER_AUTH_FAILED` | Provider rejected server credentials (401/403) |
| 503 | `AI_PROVIDER_NOT_CONFIGURED` | Missing/invalid provider configuration |
| 503 | `AI_PROVIDER_UNAVAILABLE` | Provider could not be reached |
| 503 | `AI_MODEL_UNAVAILABLE` | Configured model was not found (404) |
| 503 | `AI_PROVIDER_BUSY` | Provider rate-limited the request (429) |
| 504 | `AI_PROVIDER_TIMEOUT` | Provider did not respond within `AI_TIMEOUT_MS` |

`retryable` is `true` for transient failures (timeouts, unreachable provider,
busy provider, invalid AI output, 5xx provider errors) and `false` for
validation, parsing, and configuration errors. The frontend only offers a retry
button for retryable failures.

### `POST /api/v1/analysis/roadmap`

Generates a personalized learning roadmap from a completed analysis. The
endpoint receives the analysis data as JSON (not the original resume file) and
derives gap targets on the server.

Request body:

```json
{
  "mode": "job",
  "analysis": {
    "mode": "job",
    "resume": {
      "extractedSkills": [
        {
          "name": "React",
          "category": "framework",
          "confidence": 0.9,
          "estimatedProficiency": { "level": "intermediate", "score": 68 }
        }
      ]
    },
    "job": {
      "title": "Frontend Developer",
      "requiredSkills": [{ "name": "HTML", "category": "programming-language" }],
      "preferredSkills": [{ "name": "Next.js", "category": "framework" }]
    }
  }
}
```

- `mode` is required and must be `resume` or `job` (trimmed, case-insensitive).
- `analysis.resume.extractedSkills` is required. Each skill accepts `name`
  plus optional `category`, `confidence` (0–1), and `estimatedProficiency`
  (`{ level, score }`).
- `analysis.job` is required in `job` mode (`title`, `requiredSkills`,
  `preferredSkills`); optional in `resume` mode.
- If `analysis.mode` is supplied it must match `mode`.
- The client sends only these minimal fields; raw resume text, evidence, and the
  job description are not needed.

#### Roadmap for a saved analysis

Authentication is optional. When signed in, the client may send only:

```json
{ "analysisId": "<saved analysis id>", "mode": "job" }
```

- `mode` is optional; when supplied it must match the stored analysis mode
  (`400 INVALID_ROADMAP_REQUEST` otherwise).
- The server loads the saved analysis, verifies ownership, and uses the stored
  analysis as the source of truth. The generated roadmap — including empty
  no-gap/no-skill roadmaps — is persisted on that record and the response
  `data` includes `analysisId`.
- Guest requests that include `analysisId` return `401 AUTH_REQUIRED`.
- Malformed ids return `400 INVALID_ANALYSIS_ID`, missing records return
  `404 ANALYSIS_NOT_FOUND`, and records owned by another user return
  `403 FORBIDDEN`.
- Signed-in requests that send the analysis body without `analysisId` still
  work, but the roadmap is not attached to any history record.

Response with steps:

```json
{
  "success": true,
  "message": "Learning roadmap generated.",
  "data": {
    "mode": "job",
    "targetRole": "Frontend Developer",
    "roadmap": [
      {
        "order": 1,
        "skill": "HTML",
        "priority": "high",
        "phase": 1,
        "rationale": "HTML is a required skill from the job description that was not found in the resume.",
        "objectives": ["Use semantic landmarks and headings", "Build accessible forms"],
        "project": "Build a semantic landing page for a small product",
        "estimatedHours": 10
      }
    ],
    "reason": null,
    "meta": {
      "provider": "ollama",
      "model": "qwen2.5:0.5b",
      "generatedAt": "2026-01-01T00:00:00.000Z"
    }
  }
}
```

Response when the analysis has no gaps (no AI call is made; this works even if
no AI provider is configured):

```json
{
  "success": true,
  "message": "No learning roadmap is needed for this analysis.",
  "data": {
    "mode": "resume",
    "targetRole": null,
    "roadmap": [],
    "reason": "no_gaps",
    "meta": { "provider": null, "model": null, "generatedAt": "2026-01-01T00:00:00.000Z" }
  }
}
```

- `reason` is `null` when steps are returned, `"no_gaps"` when targets were
  derived but none need work, and `"no_skills"` when resume mode received zero
  extracted skills.
- `priority` is `high`, `medium`, or `low`; `phase` is `1`–`4`; `order` is
  sequential after sorting by phase. At most 6 steps are returned.
- Roadmap steps contain no external links or fabricated learning resources.
  Objectives, project, rationale, and estimated hours are AI-generated
  suggestions, not verified assessments.

#### Target selection

Skill names are matched with the same normalization as the dashboard
(case/space/punctuation-insensitive, ignoring a trailing `js` for names longer
than 3 characters, so `React.js`, `ReactJS`, and `React` match). At most 6
targets are sent to the AI provider.

- **Resume mode** mirrors the dashboard strength/growth split. Strong skills
  (score ≥ 60 and confidence ≥ 0.5) are skipped; if none qualify, the top 3
  skills by score are treated as strengths. Remaining skills with score < 60 or
  an `unknown` level become targets, highest score first. Suggested priority is
  `high` when score < 30 or the level is `unknown`, otherwise `medium`.
- **Job mode** targets missing required skills first (`high`), then required
  skills present in the resume at low proficiency (score < 60 or level
  `beginner`/`unknown`; priority `high` when score < 30 or level `unknown`,
  otherwise `medium`), then missing preferred skills (`low`). A preferred skill
  that duplicates a required skill is ignored.

#### Roadmap AI output and retries

The AI response is validated against a zod schema equivalent to:

```json
{
  "steps": [
    {
      "skill": "HTML",
      "priority": "high",
      "phase": 1,
      "rationale": "string",
      "objectives": ["string"],
      "project": "string",
      "estimatedHours": 10
    }
  ]
}
```

- 1–12 raw AI steps with 1–2 distinct objectives each (duplicates are trimmed
  and dropped before the cap), phase 1–4, and integer estimated hours 4–40 are
  accepted. The structured-output JSON Schema asks for at most 6 steps, 2
  objectives, and bounded string lengths so small models stay fast and concise.
  The formatter deduplicates skills, enforces target-list membership using the
  canonical target names, sorts by phase (keeping model order within a phase),
  caps output at 6 steps, and assigns sequential `order`.
- The provider is called with the same structured-output JSON Schema mechanism
  as analysis. If the output is malformed JSON, fails schema validation, or
  references any skill outside the target list, one repair retry is made with
  feedback (and a shorter-output hint when the provider flagged the response as
  truncated). Failure after the retry returns `502 AI_INVALID_RESPONSE` with
  `retryable: true`.
- Provider configuration, timeout, unreachable, busy, auth, and HTTP error codes
  are the same as `/analysis/process` (`AI_PROVIDER_*`, `504`/`503`/`502`).

Roadmap-specific validation errors:

| HTTP | Code | When |
| --- | --- | --- |
| 400 | `INVALID_ANALYSIS_MODE` | Missing or unknown roadmap `mode` |
| 400 | `INVALID_ROADMAP_REQUEST` | Invalid analysis shape, `analysis.mode` mismatch, `job` mode without `job` requirements, or `mode` not matching the saved analysis |
| 400 | `INVALID_ANALYSIS_ID` | Malformed `analysisId` |
| 400 | `INVALID_JSON` | Malformed JSON request body |
| 401 | `AUTH_REQUIRED` | Guest request included `analysisId` |
| 401 | `INVALID_TOKEN` / `TOKEN_EXPIRED` | Invalid or expired bearer token supplied |
| 403 | `FORBIDDEN` | `analysisId` belongs to another user |
| 404 | `ANALYSIS_NOT_FOUND` | `analysisId` does not exist |

### Saved analysis history (authenticated)

All history endpoints require `Authorization: Bearer <token>` and only expose
records owned by the token's user. Errors: `401 AUTH_REQUIRED` /
`INVALID_TOKEN` / `TOKEN_EXPIRED`, `400 INVALID_ANALYSIS_ID` for malformed ids,
`404 ANALYSIS_NOT_FOUND` for missing records, and `403 FORBIDDEN` when the
record belongs to another user.

#### `GET /api/v1/analysis/history`

Returns `{ items, count }`, newest first, with lightweight summaries (no
analysis JSON or roadmap step bodies):

```json
{
  "success": true,
  "message": "Analysis history loaded.",
  "data": {
    "items": [
      {
        "id": "…",
        "mode": "job",
        "fileName": "jane-doe.pdf",
        "targetRole": "Frontend Developer",
        "skillCount": 8,
        "hasRoadmap": true,
        "roadmapStepCount": 6,
        "roadmapCompletedCount": 2,
        "roadmapProgressPercent": 33,
        "roadmapReason": null,
        "createdAt": "2026-01-01T00:00:00.000Z",
        "updatedAt": "2026-01-01T00:05:00.000Z"
      }
    ],
    "count": 1
  }
}
```

`hasRoadmap` is true once a roadmap has been generated, including empty no-gap
roadmaps (`roadmapStepCount: 0`, `roadmapReason: "no_gaps"`).
`roadmapCompletedCount` and `roadmapProgressPercent` are derived from the
persisted progress and are `0` when no roadmap exists or no steps are complete.

#### `GET /api/v1/analysis/history/:id`

Returns the full saved record:

```json
{
  "success": true,
  "message": "Saved analysis loaded.",
  "data": {
    "id": "…",
    "mode": "job",
    "file": { "name": "jane-doe.pdf", "size": 12345, "mimeType": "application/pdf", "type": "pdf" },
    "analysis": { "...same shape as the /analysis/process data, without savedAnalysisId/savedAt..." },
    "roadmap": {
      "items": [],
      "reason": null,
      "targetRole": "Frontend Developer",
      "meta": { "provider": "ollama", "model": "qwen2.5:0.5b", "generatedAt": "..." },
      "stepCount": 6,
      "completedSteps": [1, 3],
      "progressUpdatedAt": "2026-01-01T00:06:00.000Z",
      "completedStepCount": 2,
      "progressPercent": 33,
      "generatedAt": "..."
    },
    "createdAt": "...",
    "updatedAt": "..."
  }
}
```

`roadmap` is `null` until a roadmap has been generated. `completedSteps` stores
the step `order` values marked complete; the AI-generated `items` are never
modified. `completedStepCount` and `progressPercent` are derived on read. The
response never includes `userId` or file bytes.

#### `PATCH /api/v1/analysis/history/:id/roadmap/progress`

Requires `Authorization: Bearer <token>`. Marks one roadmap step complete or
incomplete. Request body:

```json
{ "order": 1, "completed": true }
```

- `order` must be a positive integer matching an existing roadmap step.
- `completed` must be a boolean.
- Returns `200` with `{ "analysisId": "…", "roadmap": { ...roadmap with progress fields... } }`.
- `400 INVALID_PROGRESS_REQUEST` for an invalid body or unknown step order.
- `409 ROADMAP_NOT_GENERATED` when the analysis has no generated roadmap yet.
- `500 PROGRESS_UPDATE_FAILED` (`retryable: true`) if the progress write fails.
- Ownership errors match the other history endpoints (`400 INVALID_ANALYSIS_ID`,
  `404 ANALYSIS_NOT_FOUND`, `403 FORBIDDEN`).
- Regenerating a saved roadmap via `POST /analysis/roadmap` with `analysisId`
  replaces the roadmap and resets `completedSteps` to `[]`.

#### `DELETE /api/v1/analysis/history/:id`

Deletes the owned record and returns `200` with
`{ "success": true, "message": "Analysis deleted.", "data": { "id": "…" } }`.

### `GET /api/v1/health`

Returns application status plus a safe AI summary:

```json
{
  "success": true,
  "message": "SkillMap-AI API is running.",
  "data": {
    "application": "SkillMap-AI",
    "status": "healthy",
    "environment": "production",
    "ai": { "provider": "openrouter", "model": "openrouter/free", "configured": true }
  }
}
```

### Example request

```bash
curl -X POST http://localhost:5000/api/v1/analysis/process \
  -H "Accept: application/json" \
  -F "mode=job" \
  -F "jobDescription=Frontend Developer with strong React and TypeScript experience..." \
  -F "resume=@./resume.pdf"
```

## How the pipeline works

1. `middleware/uploadResume.js` accepts a single file into memory (no disk
   writes) and rejects unsupported extensions and files over 5 MB.
2. `utils/fileValidation.js` sanitizes the file name and verifies extension,
   declared MIME type, and magic bytes (`%PDF-`, ZIP for DOCX, OLE for DOC).
3. `services/documentService.js` extracts text with `pdf-parse` (PDF),
   `mammoth` (DOCX), or `word-extractor` (legacy `.doc`). The `.doc` parser needs
   a path, so `utils/tempFile.js` writes it to a private temp directory
   (`skillmap-ai-*`, mode `0600`) and always removes it in a `finally` block.
   Empty or unreadable text is rejected, never silently returned.
4. `services/skillExtractionService.js` builds the prompt, calls the configured
   provider, parses and validates the response with zod, and makes at most one
   repair attempt with validation feedback. The JSON Schema sent to Ollama uses a
   compact flat `resume.skills` array (with a `category` per skill) plus tight
   `maxItems`/`maxLength`/integer bounds so small local models stay concise
   without dropping information: at most 4 resume skills (3 when a job
   description is present), 5 required and 3 preferred job skills, and up to 3
   items per education/experience/project/certification/job-detail list. Job
   list items allow up to 160 characters (one complete, concise sentence) and
   job skill evidence up to 120 characters so lines are not truncated mid-word.
   `normalizeAIResponse` in
   `schemas/analysisSchemas.js` maps that compact shape (and still accepts the
   legacy seven-array shape) into the public category arrays. If the provider
   reports the output was cut off by the token limit (`done_reason: "length"` /
   `finish_reason: "length"`), the one repair retry tells the model to return
   shorter content.
5. `services/analysisFormatter.js` normalizes categories, deduplicates skills,
   removes preferred skills that duplicate required skills, preserves the
   original job description, and marks proficiency estimates as inferences.
6. For roadmaps, `services/roadmapTargets.js` derives up to 6 gap targets from
   that analysis. `services/roadmapService.js` skips the AI provider entirely
   when there are no targets, otherwise builds the prompt in
   `services/prompts/roadmapPrompt.js`, calls the provider with a roadmap JSON
   Schema, validates/repairs the response, and formats the final steps.

### AI provider adapter

- `services/ai/ollamaProvider.js` calls `POST {OLLAMA_BASE_URL}/api/chat` with
  `stream: false`, `keep_alive` (default `30m` via `OLLAMA_KEEP_ALIVE`),
  `temperature: 0.1`, `top_p: 0.9`, bounded `num_ctx`/`num_predict`, and a JSON
  Schema in `format` (Ollama structured outputs) so the model emits the expected
  object shape. It falls back to `format: "json"` only when no schema is supplied.
- `services/ai/openAICompatibleProvider.js` calls
  `POST {OPENAI_BASE_URL}/chat/completions` with `response_format:
  { "type": "json_object" }`.
- `services/ai/openRouterProvider.js` reuses the same chat-completions transport
  with `POST {OPENROUTER_BASE_URL}/chat/completions` (default
  `https://openrouter.ai/api/v1/chat/completions`), `OPENROUTER_MODEL` (default
  `openrouter/free`), an `X-Title: SkillMap-AI` header, and an optional
  `HTTP-Referer` header from `OPENROUTER_SITE_URL`. It sends
  `reasoning: { enabled: false }` by default (`OPENROUTER_REASONING=off`) because
  many free OpenRouter models are reasoning models that otherwise spend more
  than 60 seconds thinking on the extraction prompt; set `OPENROUTER_REASONING`
  to `auto`, an effort level, or a token cap to change this. The transport
  retries once without optional parameters (`response_format` and `reasoning`)
  when a provider rejects them with HTTP `400`/`422`; the prompts already request
  JSON and the parse/validation/repair loop still applies. OpenRouter requests
  never include paid model fallbacks.
- All adapters (`ollama`, `openrouter`, `openai-compatible`) return
  `{ text, provider, model, truncated }`, where `truncated` is true when Ollama
  reports `done_reason: "length"` or a chat-completions provider reports
  `finish_reason: "length"`. The analysis and roadmap repair retries use that
  flag to ask for shorter content.
- `services/ai/request.js` enforces `AI_TIMEOUT_MS`, propagates client aborts,
  and maps provider failures to the error codes above without logging or
  returning provider response bodies (which may echo prompt content).

## Security and privacy

- Uploads stay in memory; only the legacy `.doc` parser uses a short-lived temp
  file that is deleted immediately.
- Uploaded files are never executed or served back.
- Resume and job-description contents are never logged. Server logs contain only
  request metadata and error codes. Persistence failures log only safe metadata
  (never the analysis document or extracted resume text).
- Prompt inputs are wrapped in `<resume>` / `<job_description>` tags and the
  system prompt instructs the model to treat them as untrusted data.
- API keys and `JWT_SECRET` live only in server environment variables and are
  never exposed to the client or included in responses.
- Request bodies are size-limited; job descriptions are capped at 10,000
  characters; prompt inputs are truncated to safe lengths.
- Passwords are hashed with bcrypt (`bcryptjs`, 10 rounds). `passwordHash` is
  excluded from queries by default and stripped from `toJSON`, and auth
  responses only return `{ id, name, email, createdAt }`. Password changes and
  account deletion both require the current password.
- Login failures are uniform (`401 INVALID_CREDENTIALS` with the same message)
  whether the email is unknown or the password is wrong, so the endpoint does
  not reveal which accounts exist. Registration still must return `409` for
  duplicate emails to be usable.
- JWTs are HS256 with issuer `skillmap-ai`; the secret is read at runtime via
  `getJwtSecret()`, and auth fails closed with `500 AUTH_NOT_CONFIGURED` if it
  is missing or blank. A token is rejected if the user was deleted.
- History and saved-analysis routes enforce ownership server-side: malformed
  ids return `400`, missing records `404`, and records owned by another user
  `403`. Roadmap generation by `analysisId` applies the same checks before
  reading the analysis or calling the AI provider.
- Saved analyses store the analysis JSON, mode, and file metadata (name, size,
  MIME type, type) — never the uploaded file bytes, and the schema has no
  field for them. Deleting an analysis removes the whole record. Deleting an
  account first removes all of that user's saved analyses and then the user
  record; tokens for the deleted account are rejected on the next request.
- Logout is stateless (`POST /auth/logout` is public and always returns `200`);
  the client simply discards its token, so an already-issued token remains
  valid until it expires. There is no server-side token denylist. For the same
  reason, changing a password does not invalidate existing tokens; only future
  logins require the new password.
- The client keeps the JWT in `localStorage`, which means a successful XSS
  attack could read it. This tradeoff is accepted for this phase instead of
  httpOnly cookies because the API and client are deployed separately and no
  CSRF/refresh-token flow exists yet.

## Frontend integration

- `client/src/services/analysisApi.js` posts the real `FormData` to
  `/api/v1/analysis/process` with `Accept: application/x-ndjson`, parses streamed
  progress events, and throws typed `AnalysisRequestError` instances. It also
  exports `buildAuthHeaders(token)`, optional `token` support on
  `processAnalysisRequest` and `generateRoadmapRequest`, and the history
  helpers `listAnalysesRequest`, `getAnalysisRequest`,
  `deleteAnalysisRequest`, and `updateRoadmapProgressRequest`.
- `client/src/services/authApi.js` wraps the register/login/me/logout requests
  plus `updateProfileRequest`, `changePasswordRequest`, and
  `deleteAccountRequest`, and owns the `localStorage` session helpers
  (`skillmap.auth.token` and the cached `skillmap.auth.user`).
- `client/src/context/AuthProvider.jsx` restores the stored session on startup
  and validates the token with `GET /auth/me`. It clears the session only on a
  `401`/`403` from `/auth/me`, and exposes `user`, `token`,
  `isAuthenticated`, `initializing`, `login`, `register`, `logout`,
  `clearSession`, `updateProfile`, `changePassword`, and `deleteAccount`. The
  profile/password/delete methods clear the session on `401`; deleting the
  account also clears it on success.
- `client/src/pages/LoginPage.jsx` and `RegisterPage.jsx` share `AuthInput` and
  `AuthLayout`, mirror the server's validation rules client-side (register
  includes a confirm-password field), map `EMAIL_ALREADY_REGISTERED` to an
  inline email error, and redirect only to safe internal targets
  (`client/src/utils/safeRedirect.js`, rejecting external, protocol-relative,
  and auth-page redirects; the default target is `/home`).
- `client/src/App.jsx` uses manual pathname matching with trailing-slash
  normalization. `RequireAuth` guards `/home`, `/history`, `/profile`, and every
  `/analyze*` route (`/analyze`, `/analyze/details`, `/analyze/processing`,
  `/analyze/results`, and `/analyze/results/:id`), shows a loading screen while
  the stored session is validated, and otherwise redirects to `/login` with
  `state.from`. `/` shows the marketing landing page only to signed-out
  visitors; signed-in users are redirected to `/home`, so the landing page is
  never shown after login. `PublicOnly` wraps `/login` and `/register` and sends
  signed-in users to the safe `from` target or `/home`. The landing page
  analysis CTA sends guests to `/login` with `from: "/analyze"`. The dev-only
  sample preview at `/analyze/results?sample=resume|job` remains available in
  Vite dev mode only and is still behind login.
- `client/src/pages/HomePage.jsx` is the signed-in home page: a dark emerald
  hero with the primary "Start new analysis" action to `/analyze`, a live
  progress snapshot computed from `GET /analysis/history` (overall roadmap
  progress ring, saved analyses, roadmaps, completed/total steps), resume and
  job-based mode cards that preselect the mode at `/analyze`, a recent-analyses
  panel (latest three saved records with roadmap progress), and account
  shortcuts to History and Profile. Loading/error/retry states clear the session
  on `401`, and retry is offered only for retryable failures. All analysis flows
  start from this protected home page.
- `client/src/pages/LandingPage.jsx` (signed-out visitors only) has four real
  sections targeted by the navbar anchors: the hero (`#home`), a features grid
  (`#features`), a four-step "How It Works" flow (`#how-it-works`), and an
  about panel (`#about`), followed by a full footer with brand tagline, section
  links, account links, and copyright. The navbar active link is derived from
  whichever section is currently in view.
- `client/src/components/Navbar.jsx` renders the landing page navigation (only
  shown to signed-out visitors) with Sign in / Create account controls.
- `client/src/pages/ProfilePage.jsx` shows account details (name, email, member
  since), activity stats computed client-side from `GET /analysis/history`
  (saved analyses, generated roadmaps, completed/total roadmap steps and overall
  progress), an edit-name form, a change-password form, a password-confirmed
  delete-account flow, and sign out. Validation and server errors are shown
  inline; stats retry only for retryable failures.
- `client/src/pages/Processing.jsx` shows only real stages: "Uploading resume"
  (client-side until the first server event), "Extracting document text",
  "Identifying skills", and "Preparing analysis". It passes the auth token,
  navigates to `/analyze/results/:savedAnalysisId` when the server saved the
  analysis, otherwise to `/analyze/results` with the in-memory result, and
  offers retry only for retryable errors. A `401` clears the session and shows
  a non-retryable error with a "Sign in again" link. Privacy copy differs for
  signed-in users and guests.
- `client/src/pages/HistoryPage.jsx` lists the user's saved analyses with
  mode, file name, target role, skill count, saved date, roadmap status, and
  roadmap progress (completed/total steps and a progress bar); the user chip
  links to `/profile`; supports inline delete confirmation with inline errors;
  removes stale items when a delete returns `404`; clears the session on `401`;
  and offers retry only for retryable load failures.
- `client/src/utils/buildDashboardData.js` derives dashboard values from the
  real response (matched/missing/improvement skills, skill match percentage,
  radar series). It never invents values; `roadmap` stays `[]` there because
  roadmap steps come from the separate roadmap endpoint.
- `client/src/services/analysisApi.js` also exports `generateRoadmapRequest`
  (and `buildRoadmapPayload`), which posts the minimal analysis subset — or
  only `{ analysisId, mode }` for a saved analysis — to
  `/api/v1/analysis/roadmap` and throws typed `AnalysisRequestError` instances
  on failure.
- `client/src/pages/SkillMapDashboard.jsx` supports three real modes plus the
  dev sample preview:
  - In-memory results (guest or unsaved) require real analysis state and
    redirect to `/analyze` otherwise; the roadmap is generated automatically
    and retried only for retryable failures.
  - Saved results at `/analyze/results/:id` are owned by `SavedAnalysisPage`,
    which loads `GET /analysis/history/:id` with the token. A stored roadmap
    (`generatedAt` present, including empty no-gap roadmaps) is shown as-is
    and never triggers AI; otherwise the roadmap is generated with
    `{ analysisId, mode, token }` and persisted. A `403` shows an
    access-denied state without signing out; a `404`/invalid id shows a
    not-found state; a `401` clears the session and `RequireAuth` redirects to
    login.
  - The old sample dashboard is preserved only as a development preview at
    `/analyze/results?sample=resume` or `/analyze/results?sample=job` when
    running in Vite dev mode. Production builds never show sample data and
    real analyses never fall back to it.
- `client/src/components/dashboard/LearningRoadmap.jsx` renders loading,
  error/retry, no-gap/no-skill empty states, and real roadmap steps with
  priority, phase, rationale, objectives, project, and estimated hours. For
  saved roadmaps it also shows a progress bar, per-step complete/incomplete
  toggles (optimistic-free: the server response is applied), and a
  regenerate action with an explicit confirmation that progress resets.
  Regeneration calls `POST /analysis/roadmap` with `analysisId`, replaces the
  roadmap only after it is persisted, and retries only for retryable failures.
  Sample previews and unsaved results do not show progress/regenerate controls.

## Free cloud deployment (OpenRouter)

This project can run at **$0** using free tiers:

| Part | Free service | Notes |
| --- | --- | --- |
| Client | Cloudflare Pages, Vercel, or Netlify | Static Vite build with HTTPS and SPA rewrites |
| API | Render free Web Service | Blueprint in `render.yaml`; sleeps after idle so the first request can be slow |
| Database | MongoDB Atlas M0 | Free 512 MB cluster |
| AI | OpenRouter free models | `openrouter/free` or a model ID ending in `:free` |

### 1. OpenRouter API key

1. Create an account and API key at <https://openrouter.ai/keys>.
2. Set `OPENROUTER_API_KEY` on the API host (never in client code).
3. Keep `OPENROUTER_MODEL=openrouter/free` to use OpenRouter's free Models
   Router, which only routes to free models, or pin a specific model whose ID
   ends in `:free` (browse current free models at
   <https://openrouter.ai/models?pricing=free>). Free model availability
   changes over time; if `OPENROUTER_MODEL` is retired, analysis returns
   `AI_MODEL_UNAVAILABLE` until you update the model ID.
4. To guarantee zero cost, use only `openrouter/free` or `:free` model IDs and
   do not configure paid fallback models or paid plugins.
5. OpenRouter's free tier is rate-limited (currently 20 requests/minute and 50
   requests/day for accounts that have purchased less than 10 credits; 1000
   requests/day after that). Rate-limited requests surface as
   `503 AI_PROVIDER_BUSY`.
6. Free model providers may log or train on prompts according to their own
   policies. Check <https://openrouter.ai/settings/privacy>. If OpenRouter
   rejects free-model routing because of your privacy setting, the provider
   may report no available endpoint for the model; allow the relevant free
   providers only if that is acceptable for the resumes you process.

### 2. MongoDB Atlas

Create a free M0 cluster and database user, copy the connection string, and add
it as `MONGODB_URI`. Add your API host's outbound IPs to Atlas Network Access
(or `0.0.0.0/0` with a strong database password for a demo).

### 3. API on Render

**Blueprint:** in Render choose **New > Blueprint** and select this repository;
`render.yaml` creates a free Node web service with root directory `server`,
build command `npm ci`, start command `npm start`, health check
`/api/v1/health`, and the OpenRouter settings. Enter the `sync: false` values
when prompted (`CLIENT_URL`, `MONGODB_URI`, `OPENROUTER_API_KEY`); Render
generates `JWT_SECRET`.

**Manual web service:** root directory `server`, build `npm ci`, start
`npm start`, health check path `/api/v1/health`, with these environment
variables:

```env
NODE_ENV=production
CLIENT_URL=https://your-client.pages.dev
MONGODB_URI=mongodb+srv://...
JWT_SECRET=<long random secret>
AI_PROVIDER=openrouter
OPENROUTER_API_KEY=<your OpenRouter key>
OPENROUTER_MODEL=openrouter/free
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
OPENROUTER_REASONING=off
AI_TIMEOUT_MS=60000
REQUEST_TIMEOUT_MS=180000
```

`OPENROUTER_REASONING=off` is the default and is what makes free reasoning
models respond in seconds; keep it unless you deliberately want reasoning
tokens. The `.env` file is local-only and gitignored, so copy its values into
the Render dashboard (or let the Blueprint prompt you for the secrets).

`CLIENT_URL` must be the exact deployed client origin (no trailing slash); if
you do not know it yet, enter a placeholder, deploy the client, then update
`CLIENT_URL` and let Render restart. Use a normal Node web service/container,
not short-timeout serverless functions, because analysis streams NDJSON
progress events and may take longer than a serverless request limit.

After deploy, open `https://<your-api>.onrender.com/api/v1/health`; it should
report `"ai": { "provider": "openrouter", "model": "openrouter/free",
"configured": true }` without exposing the key. The free Render instance spins
down after idle and the next request may take 30-60 seconds to wake; that is
separate from the AI call.

### 4. Client on Cloudflare Pages, Vercel, or Netlify

Deploy the `client` directory with build command `npm run build` and output
directory `dist` (install command `npm ci`). Set this **build-time** variable:

```env
VITE_API_BASE_URL=https://<your-api>.onrender.com/api/v1
```

Vite bakes `VITE_API_BASE_URL` into the static bundle, so rebuild after changing
it. Never put `OPENROUTER_API_KEY`, `JWT_SECRET`, or `MONGODB_URI` in `VITE_*`
variables. SPA fallback files are already included: `client/public/_redirects`
(Cloudflare Pages and Netlify) and `client/vercel.json` (Vercel), so client
routes such as `/home`, `/analyze`, and `/history` serve `index.html` instead
of 404. If your provider does not pick them up automatically, configure its
SPA rewrite to `/index.html`.

### 5. Verify

1. Open the deployed client, register an account, upload a resume with a job
   description, and check that analysis returns results and the dashboard loads
   on refresh.
2. Generate a roadmap from the result and toggle a step to confirm authenticated
   writes work through CORS.
3. If analysis fails, check `/api/v1/health` and Render logs. `429` from
   OpenRouter is mapped to `AI_PROVIDER_BUSY`, while a wrong key gives
   `AI_PROVIDER_AUTH_FAILED`; provider error bodies are never logged or returned.

## Tests

```bash
cd server
npm test
```

The suite (171 tests) uses Node's built-in test runner and local stub HTTP
servers (for Ollama and chat-completions/OpenRouter requests), so it does not
require a real model, network access, or MongoDB.
It covers:

- PDF, DOCX, and legacy `.doc` text extraction, corrupt/empty/no-text files,
  temp-file cleanup, and file validation
- HTTP endpoint validation, error mapping, NDJSON streaming, health output, and
  response hygiene
- AI provider adapters, JSON parsing, prompt building/truncation, timeout/abort
  handling, structured-output schema caps, truncation flags, and the
  shorter-output repair retry
- Roadmap target derivation (resume/job ordering, priorities, dedupe, caps,
  no-gap/no-skill reasons), roadmap request validation, prompt shape, AI schema
  normalization, step formatting, repair retries for invalid JSON/schema and
  disallowed skills, provider failures, and the no-AI no-gap path
- Authentication and persistence (`testing/authPersistence.test.js`):
  registration/login/me/logout, password hashing and duplicate emails,
  uniform credential errors, invalid/expired/missing tokens, fail-closed
  `AUTH_NOT_CONFIGURED`, auto-save for signed-in analyses (JSON and NDJSON) with
  no file bytes, guest non-persistence, history list/detail/delete, ownership
  isolation (`401`/`403`/`404`/`400`), roadmap persistence by `analysisId`
  including empty no-gap roadmaps, mode-mismatch rejection, roadmap progress
  toggling/summary derivation/regeneration reset and validation, profile name
  updates, password changes, and account deletion with analysis cascade
- Mongoose model validation and indexing (`testing/persistenceModels.test.js`),
  including the roadmap progress fields
- Client service integration (`testing/clientAuthIntegration.test.js` and the
  analysis/roadmap service tests) covering auth session helpers, typed auth and
  history errors, signed-in save/reload/roadmap/progress round-trips, profile
  update/password change/account deletion, and the guest roadmap flow against
  the test server
- Dashboard derivation (`buildDashboardData.js`)

The Node tests always use in-memory repositories: `startTestServer()` sets
`NODE_ENV=test`, and `ANALYSIS_STORE=memory` selects the same store manually.
The repository facade switches to the MongoDB implementations in normal
runtime. Those MongoDB repositories (and the live Mongoose connection path) are
not exercised by the automated suite, which runs without a database. They were
verified once against a real cluster with a disposable user and analysis:
user create/find (with and without `passwordHash`), analysis create (file
metadata only, no bytes field), history listing, roadmap attach, ownership
isolation on attach/delete, delete, and cleanup all passed.

## Known limitations

- Scanned or image-only PDFs are not OCR'd; they return
  `RESUME_NO_READABLE_TEXT`.
- Legacy `.doc` support targets binary OLE Word documents; other legacy formats
  are rejected.
- AI extraction quality and latency depend on the configured model. The bounded
  prompts and schemas keep CPU-only Ollama output concise without dropping
  detail (measured on an Intel Core Ultra 5 125H, no GPU): with `qwen2.5:3b`,
  resume-only analyses took about 36-37 seconds and job-mode analyses took
  about 56-82 seconds (fixture, synthetic, and real resumes; short and long
  job descriptions; ~700-860 generated tokens), all with valid JSON and
  `done_reason: "stop"`. Smaller models (`gemma3:270m`,
  `qwen2.5:0.5b`) are faster on CPU but weaker at nuance: they can be
  overconfident about proficiency, misclassify a framework as a programming
  language, reuse a headered URL as `evidenceLocation`, or miss named skills.
  The default 120-second provider timeout leaves headroom for CPU-only 3B
  models, but true few-second high-quality analysis needs a GPU or an
  OpenAI-compatible cloud model. Job-mode output is capped to 3 resume skills, 5
  required and 3 preferred job skills, and 3 items per list (each list item up
  to 160 characters so one complete, concise sentence fits) to balance
  completeness with CPU time budgets; raise these caps in
  `src/config/analysisConfig.js` when using a fast model if even more detail is
  needed. The model only extracts skills and requirements supported by the text:
  if a job description gives only broad phrases (e.g., "multiple programming
  languages"), the analysis reflects those phrases and does not invent specific
  technologies. Tune `AI_TIMEOUT_MS` / `REQUEST_TIMEOUT_MS` for slower
  hardware.
- Ollama structured outputs (`format` as a JSON Schema) require a reasonably
  recent Ollama release; the adapter was tested against Ollama 0.40.26. Older
  Ollama versions may reject the schema object in `format`.
- OpenRouter free models have rate limits, variable latency, changing
  availability, and different data-retention policies; `openrouter/free` may
  choose a different free model between calls, so output style and quality can
  vary. Pin a specific `:free` model for more consistent behavior. With
  `OPENROUTER_REASONING=off`, a live job-mode analysis using
  `nvidia/nemotron-3.5-super-vl:free` completed in about 8 seconds and
  `openrouter/free` completed in about 32 seconds (without reasoning control
  both timed out at 60 seconds). The adapter is covered by automated tests
  against a local stub, including JSON-mode/reasoning fallback; live quality and
  latency depend on the selected model and account limits.
- Roadmap steps are AI-generated from the analysis's extracted skills and job
  requirements only. No external course or resource links are attached, and
  recommendations are not verified assessments. Local model latency and quality
  caveats apply to roadmap generation as well: with `qwen2.5:0.5b` a four-step
  roadmap validated in about 6-7 seconds; with `qwen2.5:3b` on CPU a one-step
  roadmap took about 8-10 seconds through the live API, and its rationales and
  projects are formulaic and similar across skills. Use a stronger/faster model
  for better planning quality and latency. When the resume already covers every
  target skill the roadmap is returned immediately as `reason: "no_gaps"` with
  no AI call.
- Guest analyses and guest roadmaps are not persisted; reloading a guest
  results page loses that state. Signed-in analyses and their generated
  roadmaps are saved to MongoDB and can be reopened from History or at
  `/analyze/results/:id`.
- Saved roadmaps can be regenerated from the dashboard, but regeneration
  replaces the stored roadmap and resets all step progress after an explicit
  confirmation; there is no version history. A saved analysis whose roadmap
  generation failed (or was never started) generates and persists its roadmap
  on first open of the saved results page.
- Profile activity stats are computed client-side from the history list
  endpoint, so they reflect the same saved records shown in History and are
  recalculated on each profile visit.
- Logout is stateless, so a token copied before sign-out remains valid until it
  expires. Changing a password does not invalidate existing tokens either.
  There is no refresh-token rotation, token denylist, rate limiting, password
  reset, or email verification yet.
- The JWT is stored in `localStorage` (see Security and privacy), which is
  weaker against XSS than an httpOnly cookie-based session.
- Automated tests use the in-memory repository seam and do not connect to
  MongoDB. The MongoDB repository operations were manually verified against a
  real cluster, but the full HTTP auth/history flow over a live MongoDB-backed
  server (`npm start` / `npm run dev`, which still connect to MongoDB before
  listening) and the React UI were not covered by an end-to-end automated test.
- A failed save after a successful analysis is logged and swallowed: the user
  still receives the analysis, but without `savedAnalysisId`, so that run does
  not appear in History.
