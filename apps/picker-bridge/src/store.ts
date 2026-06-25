import type {
  Logger,
  PickerBridgeConsumeResult,
  PickerBridgeSessionRecord,
  PickerRateLimiter,
  PickerSessionStore,
  RateLimitResult,
} from './contracts';

type StoredValue = {
  expiresAt: number;
  raw: string;
};

type RedisCommandResult<T> = {
  result?: T;
  error?: string;
};

type UpstashRedisOptions = {
  logger: Logger;
  namespace: string;
  readOnly?: boolean;
  token: string;
  url: string;
  now?: () => number;
  fetchImpl?: typeof fetch;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseSessionRecord(raw: string): PickerBridgeSessionRecord | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) {
      return null;
    }

    const sessionId =
      typeof parsed.sessionId === 'string' ? parsed.sessionId : null;
    const extensionId =
      typeof parsed.extensionId === 'string' ? parsed.extensionId : null;
    const createdAt =
      typeof parsed.createdAt === 'string' ? parsed.createdAt : null;
    const expiresAt =
      typeof parsed.expiresAt === 'string' ? parsed.expiresAt : null;
    const state =
      parsed.state === 'opening' ||
      parsed.state === 'awaiting-selection' ||
      parsed.state === 'selected' ||
      parsed.state === 'cancelled' ||
      parsed.state === 'expired' ||
      parsed.state === 'failed'
        ? parsed.state
        : null;
    const stateNonce =
      typeof parsed.stateNonce === 'string' ? parsed.stateNonce : null;
    const consumed =
      typeof parsed.consumed === 'boolean' ? parsed.consumed : null;
    const requestedMimeTypes = Array.isArray(parsed.requestedMimeTypes)
      ? parsed.requestedMimeTypes.filter(
          (
            value,
          ): value is PickerBridgeSessionRecord['requestedMimeTypes'][number] =>
            typeof value === 'string',
        )
      : null;
    const selectedFiles = Array.isArray(parsed.selectedFiles)
      ? parsed.selectedFiles.filter(
          (
            value,
          ): value is PickerBridgeSessionRecord['selectedFiles'][number] =>
            isRecord(value) &&
            typeof value.fileId === 'string' &&
            typeof value.kind === 'string' &&
            typeof value.source === 'string',
        )
      : null;

    if (
      !sessionId ||
      !extensionId ||
      !createdAt ||
      !expiresAt ||
      !state ||
      !stateNonce ||
      consumed == null ||
      !requestedMimeTypes ||
      !selectedFiles
    ) {
      return null;
    }

    return {
      consumed,
      createdAt,
      expiresAt,
      extensionId,
      requestedMimeTypes,
      selectedFiles,
      sessionId,
      state,
      stateNonce,
    };
  } catch {
    return null;
  }
}

function createConsumeResult(
  session: PickerBridgeSessionRecord,
): PickerBridgeConsumeResult {
  if (session.consumed) {
    return {
      ok: false,
      error: {
        code: 'already-consumed',
        message: 'Picker result has already been consumed.',
      },
    };
  }

  if (session.state !== 'selected') {
    return {
      ok: false,
      error: {
        code: session.state === 'cancelled' ? 'cancelled' : 'failed',
        message:
          session.state === 'cancelled'
            ? 'Picker selection was cancelled.'
            : 'Picker selection is not ready to consume.',
      },
    };
  }

  return {
    ok: true,
    value: {
      consumed: true,
      expiresAt: session.expiresAt,
      files: session.selectedFiles,
      mode: 'extension-file-ids',
      sessionId: session.sessionId,
      status: 'selected',
    },
  };
}

function getRemainingTtlSeconds(expiresAt: string, now: number) {
  return Math.max(1, Math.ceil((Date.parse(expiresAt) - now) / 1000));
}

export function createMemoryPickerSessionStore(
  now: () => number = Date.now,
): PickerSessionStore {
  const sessions = new Map<string, StoredValue>();

  function getLiveRecord(sessionId: string) {
    const stored = sessions.get(sessionId);
    if (!stored) {
      return null;
    }

    if (stored.expiresAt <= now()) {
      sessions.delete(sessionId);
      return null;
    }

    const parsed = parseSessionRecord(stored.raw);
    if (!parsed) {
      sessions.delete(sessionId);
      return null;
    }

    return parsed;
  }

  return {
    async create(session) {
      sessions.set(session.sessionId, {
        expiresAt: Date.parse(session.expiresAt),
        raw: JSON.stringify(session),
      });
    },
    async delete(sessionId) {
      sessions.delete(sessionId);
    },
    async get(sessionId) {
      return getLiveRecord(sessionId);
    },
    async update(sessionId, update) {
      const current = getLiveRecord(sessionId);
      if (!current) {
        return null;
      }

      const next = await update(current);
      if (!next) {
        sessions.delete(sessionId);
        return null;
      }

      sessions.set(sessionId, {
        expiresAt: Date.parse(next.expiresAt),
        raw: JSON.stringify(next),
      });
      return next;
    },
    async consume(sessionId) {
      const current = getLiveRecord(sessionId);
      if (!current) {
        return null;
      }

      const result = createConsumeResult(current);
      if (!result.ok) {
        if (result.error.code === 'already-consumed') {
          return result;
        }
        return result;
      }

      const next: PickerBridgeSessionRecord = {
        ...current,
        consumed: true,
      };
      sessions.set(sessionId, {
        expiresAt: Date.parse(next.expiresAt),
        raw: JSON.stringify(next),
      });
      return result;
    },
  };
}

function createRedisClient(options: UpstashRedisOptions) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const baseUrl = options.url.replace(/\/+$/, '');
  const headers = {
    authorization: `Bearer ${options.token}`,
    'content-type': 'application/json',
  };

  async function post<T>(
    path: string,
    body: unknown,
  ): Promise<RedisCommandResult<T> | RedisCommandResult<T>[]> {
    const response = await fetchImpl(`${baseUrl}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    return (await response.json()) as
      | RedisCommandResult<T>
      | RedisCommandResult<T>[];
  }

  async function command<T>(...parts: unknown[]) {
    return post<T>('/pipeline', [parts]).then((payload) => {
      const first = Array.isArray(payload) ? payload[0] : payload;
      return first;
    });
  }

  async function multi<T>(commands: unknown[][]) {
    const response = await fetchImpl(`${baseUrl}/multi-exec`, {
      method: 'POST',
      headers,
      body: JSON.stringify(commands),
    });
    return (await response.json()) as RedisCommandResult<T>[];
  }

  return {
    command,
    multi,
    post,
  };
}

export function createUpstashRedisSessionStore(
  options: UpstashRedisOptions,
): PickerSessionStore {
  const client = createRedisClient(options);
  const prefix = `${options.namespace}:session:`;
  const now = options.now ?? Date.now;

  async function readSession(sessionId: string) {
    const key = `${prefix}${sessionId}`;
    const result = await client.command<string>('GET', key);
    if (result.error || typeof result.result !== 'string') {
      return { key, session: null };
    }

    const session = parseSessionRecord(result.result);
    if (!session) {
      await client.command('DEL', key);
      options.logger.warn('Deleted corrupt picker session record.', {
        sessionId,
      });
      return { key, session: null };
    }

    return { key, session };
  }

  return {
    async create(session) {
      const key = `${prefix}${session.sessionId}`;
      await client.command(
        'SET',
        key,
        JSON.stringify(session),
        'EX',
        getRemainingTtlSeconds(session.expiresAt, now()),
        'NX',
      );
    },
    async delete(sessionId) {
      await client.command('DEL', `${prefix}${sessionId}`);
    },
    async get(sessionId) {
      const { session } = await readSession(sessionId);
      return session;
    },
    async update(sessionId, update) {
      const { key, session } = await readSession(sessionId);
      if (!session) {
        return null;
      }

      const next = await update(session);
      if (!next) {
        await client.command('DEL', key);
        return null;
      }

      await client.command('SET', key, JSON.stringify(next), 'XX', 'KEEPTTL');
      return next;
    },
    async consume(sessionId) {
      const key = `${prefix}${sessionId}`;
      const script = `
local raw = redis.call("GET", KEYS[1])
if not raw then
  return cjson.encode({ kind = "missing" })
end
local session = cjson.decode(raw)
if session.consumed then
  return cjson.encode({ kind = "already-consumed" })
end
if session.state ~= "selected" then
  return cjson.encode({ kind = session.state })
end
session.consumed = true
redis.call("SET", KEYS[1], cjson.encode(session), "KEEPTTL")
return cjson.encode({ kind = "selected", session = session })
`;
      const result = await client.multi<string>([['EVAL', script, 1, key]]);
      const raw = result[0]?.result;
      if (typeof raw !== 'string') {
        return null;
      }

      const parsed = JSON.parse(raw) as { kind?: string; session?: unknown };
      if (parsed.kind === 'missing') {
        return null;
      }
      if (parsed.kind === 'already-consumed') {
        return {
          ok: false,
          error: {
            code: 'already-consumed',
            message: 'Picker result has already been consumed.',
          },
        };
      }
      if (parsed.kind === 'cancelled') {
        return {
          ok: false,
          error: {
            code: 'cancelled',
            message: 'Picker selection was cancelled.',
          },
        };
      }
      if (!isRecord(parsed.session)) {
        return null;
      }

      const session = parseSessionRecord(JSON.stringify(parsed.session));
      return session
        ? {
            ok: true,
            value: {
              consumed: true,
              expiresAt: session.expiresAt,
              files: session.selectedFiles,
              mode: 'extension-file-ids',
              sessionId: session.sessionId,
              status: 'selected',
            },
          }
        : null;
    },
  };
}

export function createMemoryRateLimiter(
  now: () => number = Date.now,
): PickerRateLimiter {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return {
    async check(key, limit, windowMs) {
      const currentTime = now();
      const existing = buckets.get(key);
      const active =
        existing && existing.resetAt > currentTime
          ? existing
          : { count: 0, resetAt: currentTime + windowMs };

      active.count += 1;
      buckets.set(key, active);

      return {
        allowed: active.count <= limit,
        limit,
        remaining: Math.max(0, limit - active.count),
        resetAt: active.resetAt,
      };
    },
  };
}

export function createUpstashRedisRateLimiter(
  options: UpstashRedisOptions,
): PickerRateLimiter {
  const client = createRedisClient(options);
  const prefix = `${options.namespace}:rate:`;
  const now = options.now ?? Date.now;

  return {
    async check(key, limit, windowMs): Promise<RateLimitResult> {
      const redisKey = `${prefix}${key}`;
      const script = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
end
local ttl = redis.call("PTTL", KEYS[1])
return cjson.encode({ current = current, ttl = ttl })
`;
      const result = await client.multi<string>([
        ['EVAL', script, 1, redisKey, windowMs],
      ]);
      const raw = result[0]?.result;
      const parsed =
        typeof raw === 'string'
          ? (JSON.parse(raw) as { current?: number; ttl?: number })
          : {};
      const current =
        typeof parsed.current === 'number' ? parsed.current : limit + 1;
      const ttl =
        typeof parsed.ttl === 'number' && parsed.ttl > 0
          ? parsed.ttl
          : windowMs;

      return {
        allowed: current <= limit,
        limit,
        remaining: Math.max(0, limit - current),
        resetAt: now() + ttl,
      };
    },
  };
}
