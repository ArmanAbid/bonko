/** HTTP-aware errors: a status, a safe message, and optional details. */

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export function badRequest(message: string, details?: unknown): HttpError {
  return new HttpError(400, message, details);
}

export function notFound(message: string): HttpError {
  return new HttpError(404, message);
}

export function conflict(message: string, details?: unknown): HttpError {
  return new HttpError(409, message, details);
}

export function unavailable(message: string, details?: unknown): HttpError {
  return new HttpError(503, message, details);
}

/**
 * Turn any thrown value into an `HttpError`. Build failures are the user's
 * problem most of the time — an unfunded wallet, a malformed datum — so they
 * become 400s with the library's message rather than a blank 500.
 */
export function asHttpError(error: unknown): HttpError {
  if (error instanceof HttpError) return error;
  const message = error instanceof Error ? error.message : String(error);
  if (/blueprint/i.test(message) && /not found|no blueprint|build the on-chain/i.test(message)) {
    return unavailable(message);
  }
  if (
    /insufficient|not enough|UTxO|collateral|balance|fee|invalid|must|requires|needs/i.test(
      message,
    )
  ) {
    return badRequest(message);
  }
  return new HttpError(500, message);
}
