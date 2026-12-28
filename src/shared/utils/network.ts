import { asError, classifyNetworkError, HttpError } from "#shared/error.js";

type FetchUrlResult =
  | { success: true; data: Response }
  | { success: false; error: Error; data?: Response };

const MIN_ERROR_STATUS_CODE = 400;

export async function fetchUrl(
  requesterName: string,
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

    if (response.status >= MIN_ERROR_STATUS_CODE) {
      return {
        success: false,
        data: response,
        error: new HttpError(`Bad response for ${requesterName}`, `${response.status} ${response.statusText}`),
      };
    }

    return {
      success: true,
      data: response,
    };
  } catch (cause: unknown) {
    return {
      success: false,
      error: classifyNetworkError(asError(cause)),
    };
  }
}
