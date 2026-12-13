import { LLMError } from '@syntra/core';
import { RetryOptions, withRetry } from '@syntra/shared';

export interface ProviderRetryConfig {
  maxAttempts?: number;
  initialDelayMs?: number;
  maxDelayMs?: number;
}

export async function executeWithProviderRetry<T>(
  operation: () => Promise<T>,
  options: {
    signal?: AbortSignal;
    mapError: (error: unknown) => LLMError;
    retry?: ProviderRetryConfig;
  }
): Promise<T> {
  const retryOpts: RetryOptions = {
    maxAttempts: options.retry?.maxAttempts ?? 3,
    initialDelayMs: options.retry?.initialDelayMs ?? 300,
    maxDelayMs: options.retry?.maxDelayMs ?? 4000,
    signal: options.signal,
    shouldRetry: (error) => options.mapError(error).isRetryable,
  };

  try {
    return await withRetry(() => operation(), retryOpts);
  } catch (err: unknown) {
    throw options.mapError(err);
  }
}
