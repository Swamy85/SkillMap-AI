export class ApiError extends Error {
  constructor(status, code, message, { retryable = false } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.retryable = Boolean(retryable);
  }
}

export const isApiError = (error) => error instanceof ApiError;
