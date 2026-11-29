export const DEFAULT_MAX_ATTEMPTS = 5;
export const DEFAULT_LEASE_SECONDS = 60;
const DEFAULT_RETRY_BASE_MS = 5_000;
const MAX_RETRY_DELAY_MS = 5 * 60_000;

export function retryDelayMs(attemptCount: number, baseMs = DEFAULT_RETRY_BASE_MS) {
  const exponent = Math.max(0, Math.min(20, Math.trunc(attemptCount) - 1));
  return Math.min(MAX_RETRY_DELAY_MS, baseMs * 2 ** exponent);
}
