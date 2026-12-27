export const MAX_RESUME_SIZE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_RESUME_EXTENSIONS = Object.freeze(["pdf", "doc", "docx"]);

export const JOB_DESCRIPTION_MIN_LENGTH = 30;
export const JOB_DESCRIPTION_MAX_LENGTH = 10000;

export const MIN_EXTRACTED_TEXT_LENGTH = 30;
// Keep prompts compact so local models spend their time generating the answer
// instead of reading long duplicates of the resume/job description.
export const MAX_RESUME_PROMPT_CHARS = 6000;
export const MAX_JOB_DESCRIPTION_PROMPT_CHARS = 4000;

export const MAX_ROADMAP_TARGETS = 6;
export const MAX_ROADMAP_STEPS = 6;
export const MAX_ROADMAP_OBJECTIVES = 2;

// Extraction caps. Local models generate a fixed number of tokens per field, so
// bounds keep results concise enough to finish reliably while still returning
// every distinct skill and requirement the document supports.
export const MAX_AI_RESUME_SKILLS = 4;
// When a job description is included the model emits both resume and job
// sections in one response. Keep the resume side slightly leaner so the job
// requirements get enough room without exceeding CPU time budgets.
export const MAX_AI_RESUME_SKILLS_WITH_JOB = 3;
export const MAX_AI_JOB_REQUIRED_SKILLS = 5;
export const MAX_AI_JOB_PREFERRED_SKILLS = 3;
export const MAX_AI_LIST_ITEMS = 3;

// Bounded waits so a misconfigured or stalled provider cannot leave the user
// staring at a spinner for minutes. CPU-only 3B models need roughly a minute
// for a job-mode analysis with richer requirement lists, so leave headroom for
// a cold start and prompt evaluation.
export const DEFAULT_AI_TIMEOUT_MS = 120000;
export const DEFAULT_REQUEST_TIMEOUT_MS = 180000;
export const DEFAULT_OLLAMA_NUM_CTX = 6144;
// Job-mode JSON with fuller requirement lists needs more tokens than resume
// mode; leave headroom so the model never stops with done_reason=length and an
// unparseable response.
export const DEFAULT_OLLAMA_NUM_PREDICT = 2048;
export const DEFAULT_OLLAMA_KEEP_ALIVE = "30m";
