import { describe, expect, it, vi } from 'vitest';
import { createLogger, sanitizeMetadata } from './logger';

describe('background logger', () => {
  it('redacts sensitive metadata fields', () => {
    expect(
      sanitizeMetadata({
        token: 'secret-token',
        accessToken: 'secret-access-token',
        apiKey: 'secret-api-key',
        authorization: 'Bearer token',
        safe: 'value',
      }),
    ).toEqual({
      token: '[REDACTED]',
      accessToken: '[REDACTED]',
      apiKey: '[REDACTED]',
      authorization: '[REDACTED]',
      safe: 'value',
    });
  });

  it('suppresses debug logs outside development mode', () => {
    const sink = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };

    const logger = createLogger({ mode: 'production', sink });
    logger.debug('Hidden debug', { safe: true });

    expect(sink.debug).not.toHaveBeenCalled();
  });

  it('logs error metadata safely', () => {
    const sink = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };

    const logger = createLogger({ mode: 'development', sink });
    logger.error('Failure', {
      token: 'secret-token',
      reason: 'background-crash',
    });

    expect(sink.error).toHaveBeenCalledWith('Failure', {
      token: '[REDACTED]',
      reason: 'background-crash',
    });
  });
});
