export function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; message?: string };
  return (
    e.name === 'AbortError' ||
    (typeof e.message === 'string' && e.message.toLowerCase().includes('aborted'))
  );
}

export interface FetchWithTimeoutOptions extends RequestInit {
  timeoutMs?: number;
  externalSignal?: AbortSignal;
}

/**
 * Wraps fetch with both a client-side timeout and an optional external AbortSignal
 * for user-initiated cancellation. Distinguishes user abort (AbortError) from timeout.
 */
export async function fetchWithTimeout(
  url: string,
  options: FetchWithTimeoutOptions = {}
): Promise<Response> {
  const { timeoutMs = 45000, externalSignal, ...fetchInit } = options;
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      const abortErr = new DOMException('Request aborted by user', 'AbortError');
      throw abortErr;
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    return await fetch(url, {
      ...fetchInit,
      signal: controller.signal
    });
  } catch (err) {
    if (timedOut) {
      throw new Error('AI 請求逾時，請稍後重試或簡化問題。');
    }
    if (externalSignal?.aborted || isAbortError(err)) {
      throw new DOMException('Request aborted by user', 'AbortError');
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}
