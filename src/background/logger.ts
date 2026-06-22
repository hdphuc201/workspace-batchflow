import type { Logger, LogLevel, SafeMetadata } from './types';

const REDACTED_KEYS = new Set([
  'token',
  'accessToken',
  'apiKey',
  'authorization',
]);

type ConsoleSink = Pick<Console, 'debug' | 'info' | 'warn' | 'error'>;

type LoggerOptions = {
  mode?: string;
  sink?: ConsoleSink;
};

type ErrorLike = {
  name?: string;
  message?: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isErrorLike(value: unknown): value is ErrorLike {
  return isRecord(value) && ('message' in value || 'name' in value);
}

function sanitizeValue(value: unknown): SafeMetadata {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item));
  }

  if (isErrorLike(value)) {
    return {
      name: typeof value.name === 'string' ? value.name : 'Error',
      message:
        typeof value.message === 'string'
          ? value.message
          : 'Unknown error message',
    };
  }

  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, currentValue]) => {
        const shouldRedact = REDACTED_KEYS.has(key);
        return [key, shouldRedact ? '[REDACTED]' : sanitizeValue(currentValue)];
      }),
    );
  }

  return String(value);
}

export function sanitizeMetadata(metadata: unknown): SafeMetadata | undefined {
  if (typeof metadata === 'undefined') {
    return undefined;
  }

  return sanitizeValue(metadata);
}

export function createLogger(options: LoggerOptions = {}): Logger {
  const sink = options.sink ?? console;
  const mode = options.mode ?? 'production';

  function write(level: LogLevel, message: string, metadata?: unknown) {
    if (level === 'debug' && mode !== 'development') {
      return;
    }

    const safeMetadata = sanitizeMetadata(metadata);
    if (typeof safeMetadata === 'undefined') {
      sink[level](message);
      return;
    }

    sink[level](message, safeMetadata);
  }

  return {
    debug: (message, metadata) => write('debug', message, metadata),
    info: (message, metadata) => write('info', message, metadata),
    warn: (message, metadata) => write('warn', message, metadata),
    error: (message, metadata) => write('error', message, metadata),
  };
}
