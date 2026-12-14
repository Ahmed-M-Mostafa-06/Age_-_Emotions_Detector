/** Error type shared by the real API service and the mock API. See api.js for the `kind` values. */
export class ApiError extends Error {
  constructor(kind, message, { status = null, details = null, raw = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
    this.details = details;
    this.raw = raw;
  }
}
