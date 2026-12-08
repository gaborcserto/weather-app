export interface RetryOptions {
  deadlineMs: number;
  signal?: AbortSignal;
}
