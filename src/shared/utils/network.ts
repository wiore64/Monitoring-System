import { toError, classifyNetworkError, ValidationError, HttpError } from "#shared/error.js";

type FetchUrlResult =
  { success: true; data: Response } | { success: false; data?: Response; error: Error };

export async function fetchUrl(
  source: string,
  url: string,
  timeoutMs: number,
  options?: RequestInit,
): Promise<FetchUrlResult> {
  try {
    const response = await fetch(url, {
      ...options,
      signal: options?.signal
        ? AbortSignal.any([options.signal, AbortSignal.timeout(timeoutMs)])
        : AbortSignal.timeout(timeoutMs),
    });

    if (response.status >= 400) {
      return {
        success: false,
        data: response,
        error: new HttpError(`Failed to fetch a response from ${source}.`, `${response.status}`),
      };
    }

    return {
      success: true,
      data: response,
    };
  } catch (cause: unknown) {
    const error = toError(cause);

    if (!error) {
      return {
        success: false,
        error: new ValidationError(
          `Non-error thrown while fetching ${source}: ${JSON.stringify(cause)}`,
        ),
      };
    }

    return {
      success: false,
      error: classifyNetworkError(error),
    };
  }
}
