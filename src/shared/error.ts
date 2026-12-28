const DNS_ERROR_CODES = new Set([
  "EAI_AGAIN",
  "ENOTFOUND",
  "EHOSTUNREACH",
]);

const TIMEOUT_ERROR_CODES = new Set([
  "ETIMEDOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
]);

export class ValidationError extends Error {
  constructor(readonly message: string, readonly cause?: Error) {
    super(message, { cause });
    this.name = "ValidationError";
  }
}

abstract class NetworkError extends Error {
  protected constructor(readonly message: string, readonly cause?: Error) {
    super(message, { cause });
    this.name = "NetworkError";
  }
}

export class HttpError extends NetworkError {
  constructor(message: string, readonly code: string | number, cause?: Error) {
    super(message, cause);
    this.name = "HttpError";
    this.code = code;
  }
}

export class DnsError extends NetworkError {
  constructor(message: string, readonly code: string, cause?: Error) {
    super(message, cause);
    this.name = "DnsError";
    this.code = code;
  }
}

export class TimeoutError extends NetworkError {
  constructor(message: string, cause?: Error) {
    super(message, cause);
    this.name = "TimeoutError";
  }
}

export function asError(cause: unknown): Error {
  return cause instanceof Error ? cause : new Error(JSON.stringify(cause));
}

export function classifyNetworkError(error: Error): Error {
  if (error instanceof NetworkError) {
    return error;
  }

  let currentError: Error | undefined = error;

  while (true) {
    const code = ("code" in error && typeof error.code === "string" ? error.code : undefined) ?? "";

    if (DNS_ERROR_CODES.has(code)) {
      return new DnsError(currentError.message, code, error);
    }

    if (currentError.name === "TimeoutError" || TIMEOUT_ERROR_CODES.has(code)) {
      return new TimeoutError(currentError.message, asError(error.cause));
    }

    if (!currentError.cause) {
      return error;
    }

    currentError = asError(currentError.cause);
  }
}
