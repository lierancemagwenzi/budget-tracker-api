export class HttpError extends Error {
  /** @param {{ details?: unknown, code?: string }} [extra] code is a machine-readable error id for the app */
  constructor(status, message, { details, code } = {}) {
    super(message);
    this.status = status;
    this.details = details;
    this.code = code;
  }
}
