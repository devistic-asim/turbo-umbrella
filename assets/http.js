import { SourceError } from './adapters/shared.js';

export async function getJson(fetchImpl, url, options = {}) {
  const fetchFn = fetchImpl ?? globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    throw new SourceError('No fetch available');
  }
  const timeoutMs = options.timeoutMs ?? 8000;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const onAbort = () => ctrl.abort();
  options.signal?.addEventListener('abort', onAbort, { once: true });
  try {
    let response;
    try {
      response = await fetchFn(url, {
        method: 'GET',
        signal: ctrl.signal,
        headers: { accept: 'application/json' },
        redirect: 'follow',
      });
    } catch (error) {
      if (error?.name === 'AbortError') throw new SourceError('Timed out');
      throw new SourceError('Network error');
    }
    if (!response.ok) {
      throw new SourceError(`HTTP ${response.status}`);
    }
    try {
      return await response.json();
    } catch {
      throw new SourceError('Unexpected response');
    }
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onAbort);
  }
}
