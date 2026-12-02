export interface RetryOptions {
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs: number;
  deadlineMs: number;
  signal?: AbortSignal;
  random?: () => number;
}
